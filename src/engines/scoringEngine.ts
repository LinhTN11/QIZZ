import { Question, AnswerOption, FillInBlankAnswer, QuestionType } from '@/types/models';

export interface ScoringResult {
  isCorrect: boolean;
  correctOptionIds?: string[];
}

export function scoreAnswer(
  question: Question,
  answerOptions: AnswerOption[],
  fillInBlank: FillInBlankAnswer | null,
  userAnswer: { selectedOptionIds: string[]; textAnswer: string | null }
): ScoringResult {
  const { type } = question;

  switch (type) {
    case QuestionType.SINGLE_CHOICE: {
      const correctOption = answerOptions.find((opt) => opt.is_correct);
      const correctId = correctOption ? correctOption.id : null;
      
      const isCorrect =
        userAnswer.selectedOptionIds.length === 1 &&
        userAnswer.selectedOptionIds[0] === correctId;
        
      return {
        isCorrect,
        correctOptionIds: correctId ? [correctId] : [],
      };
    }

    case QuestionType.MULTIPLE_CHOICE: {
      const correctOptionIds = answerOptions
        .filter((opt) => opt.is_correct)
        .map((opt) => opt.id);
        
      const userSelectedSet = new Set(userAnswer.selectedOptionIds);
      const correctSet = new Set(correctOptionIds);

      // Check if size is same and all user options are correct
      const isCorrect =
        userSelectedSet.size === correctSet.size &&
        correctOptionIds.every((id) => userSelectedSet.has(id));

      return {
        isCorrect,
        correctOptionIds,
      };
    }

    case QuestionType.FILL_IN_BLANK: {
      if (!fillInBlank || !fillInBlank.acceptable_answers || fillInBlank.acceptable_answers.length === 0) {
        return { isCorrect: false };
      }

      const cleanUserAnswer = (userAnswer.textAnswer || '').trim();
      const isCorrect = fillInBlank.acceptable_answers.some((accepted) => {
        const cleanAccepted = accepted.trim();
        return fillInBlank.is_case_sensitive
          ? cleanUserAnswer === cleanAccepted
          : cleanUserAnswer.toLowerCase() === cleanAccepted.toLowerCase();
      });

      return { isCorrect };
    }

    case QuestionType.OPEN_ENDED:
      // Open-ended questions are always treated as correct for the sake of quiz progress.
      // The actual cognitive rating happens at SRS review.
      return { isCorrect: true };

    default:
      return { isCorrect: false };
  }
}
