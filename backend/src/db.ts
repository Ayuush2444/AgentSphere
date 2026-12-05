import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

type Value = string | number | null;
export type Query = (sql: string, ...args: Value[]) => Promise<any[]>;
export async function openDatabase() {
  const migrationDirectory = new URL('../migrations/', import.meta.url);
  const migration = readdirSync(migrationDirectory).filter(file=>file.endsWith('.sql')).sort()
    .map(file=>readFileSync(new URL(file,migrationDirectory),'utf8')).join('\n');
  if (process.env.DATABASE_URL) {
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, statement_timeout: 15000 });
    await pool.query(migration);
    if (process.env.PGVECTOR === '1') await pool.query('CREATE EXTENSION IF NOT EXISTS vector');
    const query: Query = async (sql, ...args) => (await pool.query(sql, args)).rows;
    return {
      query,
      async transaction<T>(fn: (query: Query) => Promise<T>) {
        const connection = await pool.connect();
        try {
          await connection.query('BEGIN');
          const result = await fn(async (sql, ...args) => (await connection.query(sql, args)).rows);
          await connection.query('COMMIT');
          return result;
        } catch (error) {
          await connection.query('ROLLBACK');
          throw error;
        } finally {
          connection.release();
        }
      },
      close: () => pool.end()
    };
  }
  const path = process.env.SQLITE_PATH ?? resolve(import.meta.dirname, '../../data/agentsphere.sqlite');
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  db.exec(migration);
  const execute: Query = async (sql, ...args) => {
    const positional: Value[] = [];
    const text = sql.replace(/\$(\d+)/g, (_, index) => {
      positional.push(args[Number(index) - 1]);
      return '?';
    });
    return db.prepare(text).all(...positional);
  };
  let tail: Promise<unknown> = Promise.resolve();
  function serialize<T>(fn: () => Promise<T>): Promise<T> {
    const result = tail.then(fn);
    tail = result.catch(() => undefined);
    return result;
  }
  return {
    query: ((sql, ...args) => serialize(() => execute(sql, ...args))) as Query,
    transaction: <T>(fn: (query: Query) => Promise<T>) => serialize(async () => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(execute);
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }),
    close: async () => { await tail; db.close(); }
  };
}
export type Database = Awaited<ReturnType<typeof openDatabase>>;
