import { ensureAuthTables, openSqliteDatabase, type SqliteDatabase } from '../shared/index.ts';

/** Opens the SQLite identity database and ensures canonical auth tables exist. */
export function openAuthDatabase(dbPath: string): SqliteDatabase {
  const db = openSqliteDatabase(dbPath);
  ensureAuthTables(db);
  return db;
}
