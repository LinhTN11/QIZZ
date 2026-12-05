import Database from '@tauri-apps/plugin-sql';
import localSchemaSql from '../../src-tauri/src/migrations/001_local_schema.sql?raw';

type SqlValue = string | number | boolean | null;
type Row = Record<string, unknown>;

let dbPromise: Promise<Database> | null = null;

function splitSqlStatements(sql: string): string[] {
  return sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}

export function encodeJson(value: unknown): string {
  return JSON.stringify(value);
}

export function decodeJsonArray(value: unknown): string[] {
  if (typeof value !== 'string') {
    return [];
  }

  const parsed: unknown = JSON.parse(value);
  return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
}

export function toBoolean(value: unknown): boolean {
  return value === true || value === 1;
}

export async function getLocalDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = Database.load('sqlite:qizz.db').then(async (database) => {
      await database.execute('PRAGMA foreign_keys = ON');

      for (const statement of splitSqlStatements(localSchemaSql)) {
        await database.execute(statement);
      }

      // Safe migrations for schema updates in existing databases
      const migrations = [
        "ALTER TABLE quiz_sets ADD COLUMN is_cloned INTEGER NOT NULL DEFAULT 0",
        "ALTER TABLE quiz_sets ADD COLUMN source_quiz_id TEXT",
        "ALTER TABLE quiz_sets ADD COLUMN parent_quiz_id TEXT",
        "ALTER TABLE quiz_sets ADD COLUMN sync_status TEXT NOT NULL DEFAULT 'local_only'",
        "ALTER TABLE quiz_sets ADD COLUMN local_updated_at TEXT NOT NULL DEFAULT ''",
        "ALTER TABLE quiz_sets ADD COLUMN _base_snapshot TEXT",
        "ALTER TABLE questions ADD COLUMN _base_snapshot TEXT",
        "ALTER TABLE answer_options ADD COLUMN _base_snapshot TEXT",
        "ALTER TABLE fill_in_blank_answers ADD COLUMN _base_snapshot TEXT",
      ];

      for (const migration of migrations) {
        try {
          await database.execute(migration);
        } catch {
          // Ignore error if column already exists
        }
      }

      return database;
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }

  return dbPromise;
}

export async function queryRows<T>(sql: string, params: SqlValue[] = []): Promise<T[]> {
  const database = await getLocalDb();
  return database.select<T[]>(sql, params);
}

export async function queryFirst<T>(sql: string, params: SqlValue[] = []): Promise<T | null> {
  const rows = await queryRows<T>(sql, params);
  return rows.at(0) ?? null;
}

export async function execute(sql: string, params: SqlValue[] = []): Promise<void> {
  const database = await getLocalDb();
  await database.execute(sql, params);
}

export function getString(row: Row, key: string): string {
  const value = row[key];

  if (typeof value !== 'string') {
    throw new Error(`Expected string column: ${key}`);
  }

  return value;
}

export function getNullableString(row: Row, key: string): string | null {
  const value = row[key];
  return typeof value === 'string' ? value : null;
}

export function getNumber(row: Row, key: string): number {
  const value = row[key];

  if (typeof value !== 'number') {
    throw new Error(`Expected number column: ${key}`);
  }

  return value;
}
