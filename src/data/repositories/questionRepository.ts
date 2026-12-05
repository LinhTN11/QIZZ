import { isTauri } from '@tauri-apps/api/core';
import {
  decodeJsonArray,
  encodeJson,
  execute,
  getNullableString,
  getNumber,
  getString,
  queryFirst,
  queryRows,
  toBoolean,
} from '@/data/localDb';
import { readWebDb, updateWebDb } from '@/data/webLocalStore';
import { queueSyncOperation, toSyncPayload } from '@/data/syncQueue';
import { AnswerOption, Question, QuestionType, FillInBlankAnswer } from '@/types/models';

type QuestionRow = Record<string, unknown>;
type AnswerOptionRow = Record<string, unknown>;
interface WriteOptions {
  skipSync?: boolean;
  quizSetId?: string;
}

function mapQuestion(row: QuestionRow): Question {
  return {
    id: getString(row, 'id'),
    quiz_set_id: getString(row, 'quiz_set_id'),
    type: getString(row, 'type') as QuestionType,
    order_index: getNumber(row, 'order_index'),
    question_text: getString(row, 'question_text'),
    explanation: getNullableString(row, 'explanation'),
    image_url: getNullableString(row, 'image_url'),
    created_at: getString(row, 'created_at'),
    updated_at: getString(row, 'updated_at'),
  };
}

function mapAnswerOption(row: AnswerOptionRow): AnswerOption {
  return {
    id: getString(row, 'id'),
    question_id: getString(row, 'question_id'),
    option_text: getString(row, 'option_text'),
    is_correct: toBoolean(row.is_correct),
    order_index: getNumber(row, 'order_index'),
  };
}

async function resolveQuizSetIdByQuestion(questionId: string, provided?: string): Promise<string | undefined> {
  if (provided) return provided;
  if (!isTauri()) {
    return readWebDb().questions[questionId]?.quiz_set_id;
  }
  const row = await queryFirst<Record<string, unknown>>(
    'SELECT quiz_set_id FROM questions WHERE id = ?',
    [questionId],
  );
  return row ? getString(row, 'quiz_set_id') : undefined;
}

export const questionRepository = {
  async listByQuizSet(quizSetId: string): Promise<Question[]> {
    if (!isTauri()) {
      return Object.values(readWebDb().questions)
        .filter((q) => q.quiz_set_id === quizSetId)
        .sort((a, b) => a.order_index - b.order_index);
    }

    const rows = await queryRows<QuestionRow>(
      'SELECT * FROM questions WHERE quiz_set_id = ? ORDER BY order_index ASC',
      [quizSetId],
    );
    return rows.map(mapQuestion);
  },

  async listAnswerOptions(questionId: string): Promise<AnswerOption[]> {
    if (!isTauri()) {
      return Object.values(readWebDb().answer_options)
        .filter((o) => o.question_id === questionId)
        .sort((a, b) => a.order_index - b.order_index);
    }

    const rows = await queryRows<AnswerOptionRow>(
      'SELECT * FROM answer_options WHERE question_id = ? ORDER BY order_index ASC',
      [questionId],
    );
    return rows.map(mapAnswerOption);
  },

  async upsertQuestion(question: Question, options: WriteOptions = {}): Promise<void> {
    if (!isTauri()) {
      updateWebDb((db) => {
        db.questions[question.id] = question;
      });
    } else {
      await execute(
        `INSERT INTO questions
         (id, quiz_set_id, type, order_index, question_text, explanation, image_url, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
          type = excluded.type,
          order_index = excluded.order_index,
          question_text = excluded.question_text,
          explanation = excluded.explanation,
          image_url = excluded.image_url,
          updated_at = excluded.updated_at`,
        [
          question.id,
          question.quiz_set_id,
          question.type,
          question.order_index,
          question.question_text,
          question.explanation,
          question.image_url,
          question.created_at,
          question.updated_at,
        ],
      );
    }

    if (!options.skipSync) {
      await queueSyncOperation({
        tableName: 'questions',
        recordId: question.id,
        operation: 'UPDATE',
        payload: toSyncPayload(question),
      });
    }
  },

  async upsertAnswerOption(answerOption: AnswerOption, options: WriteOptions = {}): Promise<void> {
    if (!isTauri()) {
      updateWebDb((db) => {
        db.answer_options[answerOption.id] = answerOption;
      });
    } else {
      await execute(
        `INSERT INTO answer_options (id, question_id, option_text, is_correct, order_index)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
          option_text = excluded.option_text,
          is_correct = excluded.is_correct,
          order_index = excluded.order_index`,
        [
          answerOption.id,
          answerOption.question_id,
          answerOption.option_text,
          answerOption.is_correct ? 1 : 0,
          answerOption.order_index,
        ],
      );
    }

    if (!options.skipSync) {
      const quizSetId = await resolveQuizSetIdByQuestion(answerOption.question_id, options.quizSetId);
      await queueSyncOperation({
        tableName: 'answer_options',
        recordId: answerOption.id,
        operation: 'UPDATE',
        payload: {
          ...toSyncPayload(answerOption),
          ...(quizSetId ? { quiz_set_id: quizSetId } : {}),
        },
      });
    }
  },

  async findFillInBlankAnswer(questionId: string): Promise<FillInBlankAnswer | null> {
    if (!isTauri()) {
      return (
        Object.values(readWebDb().fill_in_blank_answers).find((f) => f.question_id === questionId) ?? null
      );
    }

    const row = await queryFirst<Record<string, unknown>>(
      'SELECT * FROM fill_in_blank_answers WHERE question_id = ?',
      [questionId],
    );
    if (!row) return null;
    return {
      id: getString(row, 'id'),
      question_id: getString(row, 'question_id'),
      acceptable_answers: decodeJsonArray(row.acceptable_answers),
      is_case_sensitive: toBoolean(row.is_case_sensitive),
    };
  },

  async upsertFillInBlankAnswer(fib: FillInBlankAnswer, options: WriteOptions = {}): Promise<void> {
    if (!isTauri()) {
      updateWebDb((db) => {
        db.fill_in_blank_answers[fib.id] = fib;
      });
    } else {
      await execute(
        `INSERT INTO fill_in_blank_answers (id, question_id, acceptable_answers, is_case_sensitive)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
          acceptable_answers = excluded.acceptable_answers,
          is_case_sensitive = excluded.is_case_sensitive`,
        [
          fib.id,
          fib.question_id,
          encodeJson(fib.acceptable_answers),
          fib.is_case_sensitive ? 1 : 0,
        ],
      );
    }

    if (!options.skipSync) {
      const quizSetId = await resolveQuizSetIdByQuestion(fib.question_id, options.quizSetId);
      await queueSyncOperation({
        tableName: 'fill_in_blank_answers',
        recordId: fib.id,
        operation: 'UPDATE',
        payload: {
          ...toSyncPayload(fib),
          ...(quizSetId ? { quiz_set_id: quizSetId } : {}),
        },
      });
    }
  },

  async deleteQuestion(id: string, options: WriteOptions = {}): Promise<void> {
    const quizSetId = await resolveQuizSetIdByQuestion(id, options.quizSetId);

    if (!isTauri()) {
      updateWebDb((db) => {
        delete db.questions[id];
        for (const [optId, opt] of Object.entries(db.answer_options)) {
          if (opt.question_id === id) delete db.answer_options[optId];
        }
        for (const [fibId, fib] of Object.entries(db.fill_in_blank_answers)) {
          if (fib.question_id === id) delete db.fill_in_blank_answers[fibId];
        }
      });
    } else {
      await execute('DELETE FROM questions WHERE id = ?', [id]);
    }

    if (!options.skipSync) {
      await queueSyncOperation({
        tableName: 'questions',
        recordId: id,
        operation: 'DELETE',
        payload: { id, ...(quizSetId ? { quiz_set_id: quizSetId } : {}) },
      });
    }
  },

  async deleteAnswerOption(id: string, options: WriteOptions = {}): Promise<void> {
    let quizSetId = options.quizSetId;
    if (!quizSetId && !options.skipSync) {
      if (!isTauri()) {
        const opt = readWebDb().answer_options[id];
        if (opt) quizSetId = readWebDb().questions[opt.question_id]?.quiz_set_id;
      } else {
        const row = await queryFirst<Record<string, unknown>>(
          `SELECT q.quiz_set_id FROM answer_options ao
           INNER JOIN questions q ON ao.question_id = q.id
           WHERE ao.id = ?`,
          [id],
        );
        if (row) quizSetId = getString(row, 'quiz_set_id');
      }
    }

    if (!isTauri()) {
      updateWebDb((db) => {
        delete db.answer_options[id];
      });
    } else {
      await execute('DELETE FROM answer_options WHERE id = ?', [id]);
    }

    if (!options.skipSync) {
      await queueSyncOperation({
        tableName: 'answer_options',
        recordId: id,
        operation: 'DELETE',
        payload: { id, ...(quizSetId ? { quiz_set_id: quizSetId } : {}) },
      });
    }
  },

  async deleteAnswerOptionsForQuestion(questionId: string, options: WriteOptions = {}): Promise<void> {
    const quizSetId = await resolveQuizSetIdByQuestion(questionId, options.quizSetId);
    let ids: string[] = [];

    if (!isTauri()) {
      const db = readWebDb();
      ids = Object.values(db.answer_options)
        .filter((o) => o.question_id === questionId)
        .map((o) => o.id);
      updateWebDb((mutable) => {
        for (const optId of ids) {
          delete mutable.answer_options[optId];
        }
      });
    } else {
      const rows = await queryRows<Record<string, unknown>>(
        'SELECT id FROM answer_options WHERE question_id = ?',
        [questionId],
      );
      ids = rows.map((row) => getString(row, 'id'));
      await execute('DELETE FROM answer_options WHERE question_id = ?', [questionId]);
    }

    if (!options.skipSync) {
      for (const id of ids) {
        await queueSyncOperation({
          tableName: 'answer_options',
          recordId: id,
          operation: 'DELETE',
          payload: { id, ...(quizSetId ? { quiz_set_id: quizSetId } : {}) },
        });
      }
    }
  },

  async deleteFillInBlankAnswer(questionId: string, options: WriteOptions = {}): Promise<void> {
    const quizSetId = await resolveQuizSetIdByQuestion(questionId, options.quizSetId);
    let id: string | null = null;

    if (!isTauri()) {
      const found = Object.values(readWebDb().fill_in_blank_answers).find(
        (f) => f.question_id === questionId,
      );
      if (!found) return;
      id = found.id;
      updateWebDb((db) => {
        delete db.fill_in_blank_answers[found.id];
      });
    } else {
      const row = await queryFirst<Record<string, unknown>>(
        'SELECT id FROM fill_in_blank_answers WHERE question_id = ?',
        [questionId],
      );
      if (!row) return;
      id = getString(row, 'id');
      await execute('DELETE FROM fill_in_blank_answers WHERE question_id = ?', [questionId]);
    }

    if (!options.skipSync && id) {
      await queueSyncOperation({
        tableName: 'fill_in_blank_answers',
        recordId: id,
        operation: 'DELETE',
        payload: { id, ...(quizSetId ? { quiz_set_id: quizSetId } : {}) },
      });
    }
  },

  async findQuestionById(id: string): Promise<Question | null> {
    if (!isTauri()) {
      return readWebDb().questions[id] ?? null;
    }

    const row = await queryFirst<QuestionRow>('SELECT * FROM questions WHERE id = ?', [id]);
    return row ? mapQuestion(row) : null;
  },

  async listByQuizSets(quizSetIds: string[]): Promise<Question[]> {
    const uniqueIds = Array.from(new Set(quizSetIds.filter(Boolean)));
    if (uniqueIds.length === 0) return [];

    if (!isTauri()) {
      const idSet = new Set(uniqueIds);
      const orderRank = new Map(uniqueIds.map((id, idx) => [id, idx]));
      return Object.values(readWebDb().questions)
        .filter((q) => idSet.has(q.quiz_set_id))
        .sort((a, b) => {
          const rDiff = (orderRank.get(a.quiz_set_id) ?? 0) - (orderRank.get(b.quiz_set_id) ?? 0);
          return rDiff !== 0 ? rDiff : a.order_index - b.order_index;
        });
    }

    const results: Question[] = [];
    for (let i = 0; i < uniqueIds.length; i += 40) {
      const chunk = uniqueIds.slice(i, i + 40);
      const placeholders = chunk.map(() => '?').join(', ');
      const rows = await queryRows<QuestionRow>(
        `SELECT * FROM questions WHERE quiz_set_id IN (${placeholders}) ORDER BY order_index ASC`,
        chunk,
      );
      results.push(...rows.map(mapQuestion));
    }

    const orderRank = new Map(uniqueIds.map((id, idx) => [id, idx]));
    return results.sort((a, b) => {
      const rDiff = (orderRank.get(a.quiz_set_id) ?? 0) - (orderRank.get(b.quiz_set_id) ?? 0);
      return rDiff !== 0 ? rDiff : a.order_index - b.order_index;
    });
  },

  async listAnswerOptionsByQuizSets(quizSetIds: string[]): Promise<AnswerOption[]> {
    const uniqueIds = Array.from(new Set(quizSetIds.filter(Boolean)));
    if (uniqueIds.length === 0) return [];

    if (!isTauri()) {
      const db = readWebDb();
      const idSet = new Set(uniqueIds);
      const questionIds = new Set(
        Object.values(db.questions)
          .filter((q) => idSet.has(q.quiz_set_id))
          .map((q) => q.id),
      );
      return Object.values(db.answer_options)
        .filter((o) => questionIds.has(o.question_id))
        .sort((a, b) => a.order_index - b.order_index);
    }

    const results: AnswerOption[] = [];
    for (let i = 0; i < uniqueIds.length; i += 40) {
      const chunk = uniqueIds.slice(i, i + 40);
      const placeholders = chunk.map(() => '?').join(', ');
      const rows = await queryRows<AnswerOptionRow>(
        `SELECT ao.* FROM answer_options ao
         INNER JOIN questions q ON ao.question_id = q.id
         WHERE q.quiz_set_id IN (${placeholders})
         ORDER BY ao.order_index ASC`,
        chunk,
      );
      results.push(...rows.map(mapAnswerOption));
    }
    return results;
  },

  async listFillInBlankAnswersByQuizSets(quizSetIds: string[]): Promise<FillInBlankAnswer[]> {
    const uniqueIds = Array.from(new Set(quizSetIds.filter(Boolean)));
    if (uniqueIds.length === 0) return [];

    if (!isTauri()) {
      const db = readWebDb();
      const idSet = new Set(uniqueIds);
      const questionIds = new Set(
        Object.values(db.questions)
          .filter((q) => idSet.has(q.quiz_set_id))
          .map((q) => q.id),
      );
      return Object.values(db.fill_in_blank_answers).filter((f) => questionIds.has(f.question_id));
    }

    const results: FillInBlankAnswer[] = [];
    for (let i = 0; i < uniqueIds.length; i += 40) {
      const chunk = uniqueIds.slice(i, i + 40);
      const placeholders = chunk.map(() => '?').join(', ');
      const rows = await queryRows<Record<string, unknown>>(
        `SELECT fib.* FROM fill_in_blank_answers fib
         INNER JOIN questions q ON fib.question_id = q.id
         WHERE q.quiz_set_id IN (${placeholders})`,
        chunk,
      );
      results.push(
        ...rows.map((row) => ({
          id: getString(row, 'id'),
          question_id: getString(row, 'question_id'),
          acceptable_answers: decodeJsonArray(row.acceptable_answers),
          is_case_sensitive: toBoolean(row.is_case_sensitive),
        })),
      );
    }
    return results;
  },

  async loadQuizBundleByQuizSets(quizSetIds: string[]): Promise<{
    questions: Question[];
    answerOptions: AnswerOption[];
    fillInBlankAnswers: FillInBlankAnswer[];
  }> {
    const uniqueIds = Array.from(new Set(quizSetIds.filter(Boolean)));
    if (uniqueIds.length === 0) {
      return { questions: [], answerOptions: [], fillInBlankAnswers: [] };
    }

    const [questions, answerOptions, fillInBlankAnswers] = await Promise.all([
      questionRepository.listByQuizSets(uniqueIds),
      questionRepository.listAnswerOptionsByQuizSets(uniqueIds),
      questionRepository.listFillInBlankAnswersByQuizSets(uniqueIds),
    ]);

    return { questions, answerOptions, fillInBlankAnswers };
  },
};
