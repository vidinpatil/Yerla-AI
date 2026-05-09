import type { Keyword } from "../../types";
import { KeywordCard } from "./KeywordCard";

type KeywordsListProps = {
  keywords: Keyword[];
  modeTimers: Record<string, number>;
  processingKeys: Set<string>;
  onGenerateIdeas: (keyword: Keyword) => void;
};

export function KeywordsList({ keywords, modeTimers, processingKeys, onGenerateIdeas }: KeywordsListProps) {
  return (
    <div className="flex flex-col gap-3">
      {keywords.map((keyword) => (
        <KeywordCard
          key={keyword.id}
          keyword={keyword}
          modeTimers={modeTimers}
          processingKeys={processingKeys}
          onGenerateIdeas={onGenerateIdeas}
        />
      ))}
    </div>
  );
}
