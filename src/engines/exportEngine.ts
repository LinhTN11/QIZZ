import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import {
  QuizSet,
  Question,
  AnswerOption,
  FillInBlankAnswer,
  QuestionType,
  QuizVisibility,
  TimerMode,
  TimerExpiryAction,
  RequeueStrategy,
  SyncStatus,
} from '@/types/models';
import { quizRepository } from '@/data/repositories/quizRepository';
import { questionRepository } from '@/data/repositories/questionRepository';

// --- Zod Schema Definitions for Validation ---

const ExportedOptionSchema = z.object({
  option_text: z.string().min(1),
  is_correct: z.boolean(),
  order_index: z.number().int().min(0),
});

const ExportedFibSchema = z.object({
  acceptable_answers: z.array(z.string().min(1)).min(1),
  is_case_sensitive: z.boolean(),
});

const ExportedQuestionSchema = z.object({
  type: z.nativeEnum(QuestionType),
  order_index: z.number().int().min(0),
  question_text: z.string().min(1),
  explanation: z.string().nullable().optional(),
  image_url: z.string().nullable().optional(),
  options: z.array(ExportedOptionSchema).optional(),
  fill_in_blank: ExportedFibSchema.optional(),
});

const ExportedQuizSetSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  visibility: z.nativeEnum(QuizVisibility),
  timer_mode: z.nativeEnum(TimerMode),
  timer_seconds: z.number().positive().nullable().optional(),
  timer_expiry_action: z.nativeEnum(TimerExpiryAction),
  requeue_strategy: z.nativeEnum(RequeueStrategy),
  tags: z.array(z.string().max(50)).max(10),
  cover_image_url: z.string().nullable().optional(),
  questions: z.array(ExportedQuestionSchema).min(1),
});

type ExportedQuizSet = z.infer<typeof ExportedQuizSetSchema>;

// --- CSV Helper Functions ---

function escapeCsvField(val: string | null | undefined): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++; // skip next quote
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}

// --- Main Engine Exports ---

export const exportEngine = {
  /**
   * Export a quiz set to JSON string
   */
  async exportToJson(quizSetId: string): Promise<string> {
    const quizSet = await quizRepository.findById(quizSetId);
    if (!quizSet) throw new Error('Quiz set not found');

    const questions = await questionRepository.listByQuizSet(quizSetId);
    const exportedQuestions = await Promise.all(
      questions.map(async (q) => {
        const options = await questionRepository.listAnswerOptions(q.id);
        const fib = await questionRepository.findFillInBlankAnswer(q.id);

        const exportedQ: ExportedQuizSet['questions'][number] = {
          type: q.type,
          order_index: q.order_index,
          question_text: q.question_text,
          explanation: q.explanation,
          image_url: q.image_url,
        };

        if (q.type === QuestionType.SINGLE_CHOICE || q.type === QuestionType.MULTIPLE_CHOICE) {
          exportedQ.options = options.map((o) => ({
            option_text: o.option_text,
            is_correct: o.is_correct,
            order_index: o.order_index,
          }));
        } else if (q.type === QuestionType.FILL_IN_BLANK && fib) {
          exportedQ.fill_in_blank = {
            acceptable_answers: fib.acceptable_answers,
            is_case_sensitive: fib.is_case_sensitive,
          };
        }

        return exportedQ;
      }),
    );

    const data: ExportedQuizSet = {
      title: quizSet.title,
      description: quizSet.description,
      visibility: quizSet.visibility,
      timer_mode: quizSet.timer_mode,
      timer_seconds: quizSet.timer_seconds,
      timer_expiry_action: quizSet.timer_expiry_action,
      requeue_strategy: quizSet.requeue_strategy,
      tags: quizSet.tags,
      cover_image_url: quizSet.cover_image_url,
      questions: exportedQuestions,
    };

    return JSON.stringify(data, null, 2);
  },

  /**
   * Import a quiz set from JSON string
   */
  async importFromJson(jsonStr: string, userId: string): Promise<string> {
    const parsed = JSON.parse(jsonStr);
    const validated = ExportedQuizSetSchema.parse(parsed);

    const newQuizSetId = uuidv4();
    const now = new Date().toISOString();

    const quizSet: QuizSet = {
      id: newQuizSetId,
      user_id: userId,
      title: validated.title,
      description: validated.description ?? null,
      visibility: validated.visibility,
      timer_mode: validated.timer_mode,
      timer_seconds: validated.timer_seconds ?? null,
      timer_expiry_action: validated.timer_expiry_action,
      requeue_strategy: validated.requeue_strategy,
      tags: validated.tags,
      question_count: validated.questions.length,
      attempt_count: 0,
      cover_image_url: validated.cover_image_url ?? null,
      is_cloned: false,
      source_quiz_id: null,
      sync_status: SyncStatus.PENDING,
      local_updated_at: now,
      created_at: now,
      updated_at: now,
    };

    await quizRepository.upsert(quizSet);

    for (const q of validated.questions) {
      const questionId = uuidv4();
      const question: Question = {
        id: questionId,
        quiz_set_id: newQuizSetId,
        type: q.type,
        order_index: q.order_index,
        question_text: q.question_text,
        explanation: q.explanation ?? null,
        image_url: q.image_url ?? null,
        created_at: now,
        updated_at: now,
      };

      await questionRepository.upsertQuestion(question);

      if (q.options) {
        for (const o of q.options) {
          const option: AnswerOption = {
            id: uuidv4(),
            question_id: questionId,
            option_text: o.option_text,
            is_correct: o.is_correct,
            order_index: o.order_index,
          };
          await questionRepository.upsertAnswerOption(option);
        }
      }

      if (q.fill_in_blank) {
        const fib: FillInBlankAnswer = {
          id: uuidv4(),
          question_id: questionId,
          acceptable_answers: q.fill_in_blank.acceptable_answers,
          is_case_sensitive: q.fill_in_blank.is_case_sensitive,
        };
        await questionRepository.upsertFillInBlankAnswer(fib);
      }
    }

    // Trigger sync runner
    window.dispatchEvent(new CustomEvent('qizz:sync-requested'));

    return newQuizSetId;
  },

  /**
   * Export a quiz set to CSV string
   */
  async exportToCsv(quizSetId: string): Promise<string> {
    const quizSet = await quizRepository.findById(quizSetId);
    if (!quizSet) throw new Error('Quiz set not found');

    const questions = await questionRepository.listByQuizSet(quizSetId);
    const rows: string[][] = [
      ['Question Text', 'Type', 'Explanation', 'Options (split by |)', 'Correct Options/Blanks (split by |)', 'Case Sensitive (true/false)'],
    ];

    for (const q of questions) {
      let optionsStr = '';
      let correctStr = '';
      let caseSensitive = '';

      if (q.type === QuestionType.SINGLE_CHOICE || q.type === QuestionType.MULTIPLE_CHOICE) {
        const options = await questionRepository.listAnswerOptions(q.id);
        optionsStr = options.map((o) => o.option_text).join('|');
        correctStr = options
          .filter((o) => o.is_correct)
          .map((o) => o.option_text)
          .join('|');
      } else if (q.type === QuestionType.FILL_IN_BLANK) {
        const fib = await questionRepository.findFillInBlankAnswer(q.id);
        if (fib) {
          correctStr = fib.acceptable_answers.join('|');
          caseSensitive = String(fib.is_case_sensitive);
        }
      }

      rows.push([
        q.question_text,
        q.type,
        q.explanation || '',
        optionsStr,
        correctStr,
        caseSensitive,
      ]);
    }

    return rows.map((row) => row.map(escapeCsvField).join(',')).join('\n');
  },

  /**
   * Import a quiz set from CSV string
   */
  async importFromCsv(csvStr: string, title: string, userId: string): Promise<string> {
    const lines = csvStr
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (lines.length < 2) {
      throw new Error('CSV must contain a header row and at least one question row');
    }

    // Header validation (simple presence check)
    const headers = parseCsvLine(lines[0]);
    if (headers.length < 5) {
      throw new Error('CSV is missing required columns. Must contain: Question Text, Type, Explanation, Options, Correct Options/Blanks');
    }

    const newQuizSetId = uuidv4();
    const now = new Date().toISOString();

    const quizSet: QuizSet = {
      id: newQuizSetId,
      user_id: userId,
      title: title.trim() || 'Imported Quiz from CSV',
      description: 'Imported from CSV file.',
      visibility: QuizVisibility.PRIVATE,
      timer_mode: TimerMode.NONE,
      timer_seconds: null,
      timer_expiry_action: TimerExpiryAction.AUTO_SUBMIT,
      requeue_strategy: RequeueStrategy.AGGRESSIVE,
      tags: ['imported', 'csv'],
      question_count: lines.length - 1,
      attempt_count: 0,
      cover_image_url: null,
      is_cloned: false,
      source_quiz_id: null,
      sync_status: SyncStatus.PENDING,
      local_updated_at: now,
      created_at: now,
      updated_at: now,
    };

    await quizRepository.upsert(quizSet);

    for (let i = 1; i < lines.length; i++) {
      const fields = parseCsvLine(lines[i]);
      if (fields.length < 2) continue; // skip malformed lines

      const questionText = fields[0]?.trim();
      const typeStr = fields[1]?.trim().toLowerCase() as QuestionType;
      const explanation = fields[2]?.trim() || null;
      const optionsRaw = fields[3]?.trim() || '';
      const correctRaw = fields[4]?.trim() || '';
      const caseSensitiveRaw = fields[5]?.trim().toLowerCase() || 'false';

      if (!questionText || !typeStr) continue;

      const questionId = uuidv4();
      const question: Question = {
        id: questionId,
        quiz_set_id: newQuizSetId,
        type: typeStr,
        order_index: i - 1,
        question_text: questionText,
        explanation: explanation,
        image_url: null,
        created_at: now,
        updated_at: now,
      };

      await questionRepository.upsertQuestion(question);

      if (typeStr === QuestionType.SINGLE_CHOICE || typeStr === QuestionType.MULTIPLE_CHOICE) {
        const optionTexts = optionsRaw.split('|').map((t) => t.trim()).filter((t) => t.length > 0);
        const correctTexts = correctRaw.split('|').map((t) => t.trim()).filter((t) => t.length > 0);

        for (let optIdx = 0; optIdx < optionTexts.length; optIdx++) {
          const optText = optionTexts[optIdx];
          const isCorrect = correctTexts.includes(optText);

          const option: AnswerOption = {
            id: uuidv4(),
            question_id: questionId,
            option_text: optText,
            is_correct: isCorrect,
            order_index: optIdx,
          };
          await questionRepository.upsertAnswerOption(option);
        }
      } else if (typeStr === QuestionType.FILL_IN_BLANK) {
        const acceptableAnswers = correctRaw.split('|').map((t) => t.trim()).filter((t) => t.length > 0);
        
        const fib: FillInBlankAnswer = {
          id: uuidv4(),
          question_id: questionId,
          acceptable_answers: acceptableAnswers,
          is_case_sensitive: caseSensitiveRaw === 'true',
        };
        await questionRepository.upsertFillInBlankAnswer(fib);
      }
    }

    // Trigger sync
    window.dispatchEvent(new CustomEvent('qizz:sync-requested'));

    return newQuizSetId;
  },
};
