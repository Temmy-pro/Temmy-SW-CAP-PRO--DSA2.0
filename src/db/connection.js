import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const DEFAULT_DATABASE_PATH = resolve(
  fileURLToPath(new URL('../../data/ticketing.sqlite', import.meta.url)),
);
const SCHEMA = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

export function openDatabase(databasePath = DEFAULT_DATABASE_PATH) {
  if (typeof databasePath !== 'string' || databasePath.length === 0) {
    throw new TypeError('Database path must be a non-empty string.');
  }

  if (databasePath !== ':memory:') {
    mkdirSync(dirname(resolve(databasePath)), { recursive: true });
  }

  const database = new DatabaseSync(databasePath);
  try {
    database.exec('PRAGMA foreign_keys = ON;');
    database.exec(SCHEMA);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}
