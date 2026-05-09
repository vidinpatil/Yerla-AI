export type LogLevel = 'info' | 'warn' | 'error' | 'debug';

let logIdCounter = 0;
export const logBuffer: { id: number; timestamp: string; level: string; context: string; message: string }[] = [];
const MAX_LOG_ENTRIES = 200;

function isBrokenPipeError(error: unknown) {
  const message = typeof error === "object" && error && "message" in error ? String((error as any).message || "") : String(error || "");
  const code = typeof error === "object" && error && "code" in error ? String((error as any).code || "") : "";
  return code === "EPIPE" || message.includes("EPIPE") || message.includes("broken pipe");
}

function writeToConsole(level: LogLevel, line: string, data?: unknown) {
  const method = level === "debug" ? "log" : level;
  const logger = (console as any)[method] || console.log;
  try {
    if (data !== undefined) logger(line, typeof data === "object" ? JSON.stringify(data) : data);
    else logger(line);
  } catch (error) {
    if (!isBrokenPipeError(error)) throw error;
  }
}

export function log(level: LogLevel, context: string, message: string, data?: any) {
  const timestamp = new Date().toISOString();
  const prefix = `[${timestamp}] [${level.toUpperCase()}] [${context}]`;
  const fullMsg = data ? `${message} ${typeof data === 'object' ? JSON.stringify(data) : data}` : message;
  writeToConsole(level, `${prefix} ${message}`, data);
  // Only buffer warn/error/info (skip debug to avoid noise)
  if (level !== 'debug') {
    logBuffer.push({ id: ++logIdCounter, timestamp, level, context, message: fullMsg });
    if (logBuffer.length > MAX_LOG_ENTRIES) logBuffer.shift();
  }
}

export function generateRequestId() {
  return Math.random().toString(36).substring(2, 10).toUpperCase();
}
