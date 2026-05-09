import React from "react";
import { useStore } from "../../store/useStore";
import type { Keyword } from "../../types";
import { assessKeywordBatchUi, getBatchStatePresentation } from "../../utils/marketUi";
import { sortKeywordsForDisplay } from "./keywordsPresentation";

export function useKeywordsPageController() {
  const {
    keywords,
    showHelpModal,
    setShowHelpModal,
    processingKeys,
    modeTimers,
    fireWithRing,
    handleGenerateIdeas,
    incrementActiveModals,
    decrementActiveModals,
  } = useStore();

  React.useEffect(() => {
    if (showHelpModal) {
      incrementActiveModals();
      return () => decrementActiveModals();
    }
  }, [showHelpModal, incrementActiveModals, decrementActiveModals]);

  const sortedKeywords = React.useMemo(() => sortKeywordsForDisplay(keywords), [keywords]);

  const keywordBatchAssessment = React.useMemo(
    () => assessKeywordBatchUi(sortedKeywords),
    [sortedKeywords],
  );

  const keywordBatchPresentation = React.useMemo(
    () => getBatchStatePresentation(keywordBatchAssessment.state, "keyword"),
    [keywordBatchAssessment.state],
  );

  const openHelpModal = React.useCallback(() => {
    setShowHelpModal(true);
  }, [setShowHelpModal]);

  const closeHelpModal = React.useCallback(() => {
    setShowHelpModal(false);
  }, [setShowHelpModal]);

  const generateIdeasForKeyword = React.useCallback(
    (keyword: Keyword) => {
      fireWithRing(`ideas_${keyword.id}`, () => {
        void handleGenerateIdeas(keyword);
      });
    },
    [fireWithRing, handleGenerateIdeas],
  );

  return {
    closeHelpModal,
    generateIdeasForKeyword,
    keywordBatchAssessment,
    keywordBatchPresentation,
    modeTimers,
    openHelpModal,
    processingKeys,
    showHelpModal,
    sortedKeywords,
  };
}

export type KeywordsPageController = ReturnType<typeof useKeywordsPageController>;
