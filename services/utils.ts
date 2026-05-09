/**
 * Generic retry wrapper for async operations.
 * Useful for transient network issues with external APIs like Printify or Gemini.
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  attempts: number = 3,
  label: string = 'operation',
  delayMsOrOptions: number | {
    delayMs?: number;
    getDelayMs?: (error: any, attemptIndex: number, baseDelayMs: number, label: string) => number;
  } = 1000
): Promise<T> {
  const baseDelayMs = typeof delayMsOrOptions === 'number' ? delayMsOrOptions : (delayMsOrOptions.delayMs ?? 1000);
  const getDelayMs = typeof delayMsOrOptions === 'number' ? undefined : delayMsOrOptions.getDelayMs;
  let lastError: any;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e: any) {
      lastError = e;
      const status = e.response?.status;
      const isNetworkError = !status || status >= 500;
      
      // Don't retry on 4xx client errors (except maybe 429)
      if (status && status >= 400 && status < 500 && status !== 429) {
        throw e;
      }

      const customDelay = getDelayMs?.(e, i, baseDelayMs, label);
      const wait = Math.max(
        0,
        Number.isFinite(customDelay as number)
          ? Number(customDelay)
          : baseDelayMs * Math.pow(2, i)
      );
      console.warn(`[RETRY] ${label} failed (attempt ${i + 1}/${attempts}). Retrying in ${wait}ms... Error: ${e.message}`);
      if (i < attempts - 1) {
        await new Promise(resolve => setTimeout(resolve, wait));
      }
    }
  }
  throw lastError;
}

// Robust JSON parsing that handles common AI formatting errors
export function safeJsonParse(str: any, fallback: any = null) {
  if (!str) return fallback;
  if (typeof str === 'object') return str;
  
  const input = String(str).trim();
  
  try {
    // 1. Try standard parse
    return JSON.parse(input);
  } catch (e) {
    // Continue to more aggressive cleaning
  }

  let cleaned = input;
  try {
    // 2. Extract content from markdown code blocks if present
    const markdownMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (markdownMatch) {
      cleaned = markdownMatch[1].trim();
    } else {
      // If no markdown block, try to find the first { or [ and the last } or ]
      const firstBrace = cleaned.indexOf('{');
      const firstBracket = cleaned.indexOf('[');
      
      const start = (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) ? firstBrace : firstBracket;
      
      if (start !== -1) {
        // Find the last closing character that balances the first opening character
        const lastBrace = cleaned.lastIndexOf('}');
        const lastBracket = cleaned.lastIndexOf(']');
        const end = Math.max(lastBrace, lastBracket);
        
        if (end !== -1 && end > start) {
          cleaned = cleaned.substring(start, end + 1).trim();
        } else {
          cleaned = cleaned.substring(start).trim();
        }
      }
    }

    // 3. Basic cleaning
    // Remove comments
    cleaned = cleaned.replace(/\/\/.*$/gm, "");
    cleaned = cleaned.replace(/\/\*[\s\S]*?\*\//g, "");
    
    // Remove trailing commas in objects/arrays
    cleaned = cleaned.replace(/,\s*([\]}])/g, '$1');
    
    // Fix single quotes to double quotes (very basic, might be risky if single quotes are inside strings)
    // But often LLMs use 'key': 'value'
    // A better way is to only replace if they surround keys or values
    // cleaned = cleaned.replace(/'([^']*)':/g, '"$1":');
    
    // 4. Try parsing the cleaned string
    try {
      return JSON.parse(cleaned);
    } catch (e3) {
      // 5. Last ditch effort: if it's still failing, it might be because of extra text after the JSON
      // or it might be truncated. We try to find the balanced closing brace/bracket.
      const firstParsed = parseFirstJson(cleaned);
      if (firstParsed !== null) return firstParsed;
      
      // 6. If still failing, try to handle truncated JSON by closing open braces/brackets
      try {
        const closedJson = closeTruncatedJson(cleaned);
        return JSON.parse(closedJson);
      } catch (e4) {
        // 7. Final attempt: fix unquoted keys, newlines in strings, and missing colons
        try {
          const fixedNewlines = fixNewlinesInStrings(cleaned);
          // Fix unquoted keys
          let fixed = fixedNewlines.replace(/([{,]\s*)([a-zA-Z0-9_]+)(\s*:)/g, '$1"$2"$3');
          // Fix missing colons between property names and values
          // This regex looks for "key" "value" or "key" [array] or "key" {object} or "key" 123
          fixed = fixed.replace(/"([^"]+)"\s+("|\{|\[|\d|true|false|null)/g, '"$1": $2');
          
          const closedFixed = closeTruncatedJson(fixed);
          return JSON.parse(closedFixed);
        } catch (e5) {
          return fallback;
        }
      }
    }
  } catch (e2) {
    return fallback;
  }
}

/**
 * Fixes unescaped newlines inside JSON strings.
 */
function fixNewlinesInStrings(str: string): string {
  let result = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    if (escaped) {
      result += char;
      escaped = false;
      continue;
    }
    if (char === '\\') {
      result += char;
      escaped = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      result += char;
      continue;
    }
    if (char === '\n' && inString) {
      result += '\\n';
    } else if (char === '\r' && inString) {
      result += '\\r';
    } else {
      result += char;
    }
  }
  return result;
}

/**
 * Attempts to parse the first valid JSON object or array found in a string
 * by tracking brace/bracket balance.
 */
function parseFirstJson(str: string): any {
  let startChar = '';
  let endChar = '';
  let startIndex = -1;
  
  for (let i = 0; i < str.length; i++) {
    if (str[i] === '{') { startChar = '{'; endChar = '}'; startIndex = i; break; }
    if (str[i] === '[') { startChar = '['; endChar = ']'; startIndex = i; break; }
  }
  
  if (startIndex === -1) return null;
  
  let balance = 0;
  let inString = false;
  let escaped = false;
  
  for (let i = startIndex; i < str.length; i++) {
    const char = str[i];
    
    if (escaped) {
      escaped = false;
      continue;
    }
    
    if (char === '\\') {
      escaped = true;
      continue;
    }
    
    if (char === '"') {
      inString = !inString;
      continue;
    }
    
    if (!inString) {
      if (char === startChar) balance++;
      else if (char === endChar) {
        balance--;
        if (balance === 0) {
          const potentialJson = str.substring(startIndex, i + 1);
          try {
            return JSON.parse(potentialJson);
          } catch (e) {
            // Continue searching if this wasn't valid JSON
          }
        }
      }
    }
  }
  
  return null;
}

/**
 * Attempts to close truncated JSON by adding missing braces/brackets.
 */
function closeTruncatedJson(str: string): string {
  let cleaned = str.trim();
  
  // Track open brackets/braces in order
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  
  for (let i = 0; i < cleaned.length; i++) {
    const char = cleaned[i];
    
    if (escaped) {
      escaped = false;
      continue;
    }
    
    if (char === '\\') {
      escaped = true;
      continue;
    }
    
    if (char === '"') {
      inString = !inString;
      continue;
    }
    
    if (!inString) {
      if (char === '{' || char === '[') {
        stack.push(char);
      } else if (char === '}') {
        if (stack.length > 0 && stack[stack.length - 1] === '{') {
          stack.pop();
        }
      } else if (char === ']') {
        if (stack.length > 0 && stack[stack.length - 1] === '[') {
          stack.pop();
        }
      }
    }
  }
  
  if (inString) {
    cleaned += '"';
  }
  
  // Remove any trailing comma before closing
  cleaned = cleaned.replace(/,\s*$/, '');
  
  while (stack.length > 0) {
    const last = stack.pop();
    if (last === '{') cleaned += '}';
    else if (last === '[') cleaned += ']';
  }

  return cleaned;
}

/**
 * Phase 3.1 — canonicalize a slogan for trend-scoped dedupe.
 * Lowercase + strip non-letter/digit/space + collapse whitespace + trim.
 * Used in three places that MUST agree on the canonical form:
 *   - services/schema.ts (one-shot backfill of slogan_canonical column)
 *   - routes/ideas.ts POST /designs (pre-insert dedupe)
 *   - services/design/ideaGeneration.ts (in-memory dedupe before return)
 *
 * Unicode-aware (\p{L}\p{N}) so non-ASCII slogans canonicalize predictably.
 * Returns "" for null/undefined/empty inputs — callers should treat empty as
 * "no canonical computable" and skip dedupe rather than match every other
 * empty-canonical row in the DB.
 */
export function canonicalizeSloganForDedupe(value: any): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}
