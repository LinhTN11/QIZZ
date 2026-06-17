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
import { queueSyncOperation, toSyncPayload } from '@/data/syncQueue';
import { AnswerOption, Question, QuestionType, FillInBlankAnswer } from '@/types/models';

type QuestionRow = Record<string, unknown>;
type AnswerOptionRow = Record<string, unknown>;
interface WriteOptions {
  skipSync?: boolean;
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

export const questionRepository = {
  async listByQuizSet(quizSetId: string): Promise<Question[]> {
    const rows = await queryRows<QuestionRow>(
      'SELECT * FROM questions WHERE quiz_set_id = ? ORDER BY order_index ASC',
      [quizSetId],
    );
    return rows.map(mapQuestion);
  },

  async listAnswerOptions(questionId: string): Promise<AnswerOption[]> {
    const rows = await queryRows<AnswerOptionRow>(
      'SELECT * FROM answer_options WHERE question_id = ? ORDER BY order_index ASC',
      [questionId],
    );
    return rows.map(mapAnswerOption);
  },

  async upsertQuestion(question: Question, options: WriteOptions = {}): Promise<void> {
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

    if (!options.skipSync) {
      await queueSyncOperation({
        tableName: 'answer_options',
        recordId: answerOption.id,
        operation: 'UPDATE',
        payload: toSyncPayload(answerOption),
      });
    }
  },

  async findFillInBlankAnswer(questionId: string): Promise<FillInBlankAnswer | null> {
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

    if (!options.skipSync) {
      await queueSyncOperation({
        tableName: 'fill_in_blank_answers',
        recordId: fib.id,
        operation: 'UPDATE',
        payload: toSyncPayload(fib),
      });
    }
  },

  async deleteQuestion(id: string, options: WriteOptions = {}): Promise<void> {
    await execute('DELETE FROM questions WHERE id = ?', [id]);

    if (!options.skipSync) {
      await queueSyncOperation({
        tableName: 'questions',
        recordId: id,
        operation: 'DELETE',
        payload: { id },
      });
    }
  },

  async deleteAnswerOption(id: string, options: WriteOptions = {}): Promise<void> {
    await execute('DELETE FROM answer_options WHERE id = ?', [id]);

    if (!options.skipSync) {
      await queueSyncOperation({
        tableName: 'answer_options',
        recordId: id,
        operation: 'DELETE',
        payload: { id },
      });
    }
  },

  async deleteAnswerOptionsForQuestion(questionId: string, options: WriteOptions = {}): Promise<void> {
    const rows = await queryRows<Record<string, unknown>>(
      'SELECT id FROM answer_options WHERE question_id = ?',
      [questionId],
    );
    
    await execute('DELETE FROM answer_options WHERE question_id = ?', [questionId]);

    if (!options.skipSync) {
      for (const row of rows) {
        const id = getString(row, 'id');
        await queueSyncOperation({
          tableName: 'answer_options',
          recordId: id,
          operation: 'DELETE',
          payload: { id },
        });
      }
    }
  },

  async deleteFillInBlankAnswer(questionId: string, options: WriteOptions = {}): Promise<void> {
    const row = await queryFirst<Record<string, unknown>>(
      'SELECT id FROM fill_in_blank_answers WHERE question_id = ?',
      [questionId],
    );
    if (!row) return;
    const id = getString(row, 'id');

    await execute('DELETE FROM fill_in_blank_answers WHERE question_id = ?', [questionId]);

    if (!options.skipSync) {
      await queueSyncOperation({
        tableName: 'fill_in_blank_answers',
        recordId: id,
        operation: 'DELETE',
        payload: { id },
      });
    }
  },

  async findQuestionById(id: string): Promise<Question | null> {
    const row = await queryFirst<QuestionRow>('SELECT * FROM questions WHERE id = ?', [id]);
    return row ? mapQuestion(row) : null;
  },
};
