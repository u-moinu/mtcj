import pg from "pg";
import type { ConnectionConfig, Db, SqlParam } from "./types.js";
import { bindSql, normalizeRow } from "./sql.js";

export async function openPostgres(config: ConnectionConfig): Promise<Db> {
  const pool = new pg.Pool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    max: 8,
  });

  const run = async <T extends Record<string, unknown>>(sql: string, params: SqlParam[] = []) => {
    const result = await pool.query(bindSql("postgresql", sql), params);
    return result;
  };

  const db: Db = {
    engine: "postgresql",
    async query<T extends object>(sql: string, params: SqlParam[] = []) {
      const result = await run(sql, params);
      return result.rows.map((row) => normalizeRow(row as Record<string, unknown>) as T);
    },
    async execute(sql: string, params: SqlParam[] = []) {
      const result = await run(sql, params);
      return { affectedRows: result.rowCount ?? 0 };
    },
    async transaction<T>(fn: (tx: Db) => Promise<T>) {
      const client = await pool.connect();
      const tx: Db = {
        engine: "postgresql",
        async query<R extends object>(sql: string, params: SqlParam[] = []) {
          const result = await client.query(bindSql("postgresql", sql), params);
          return result.rows.map((row) => normalizeRow(row as Record<string, unknown>) as R);
        },
        async execute(sql: string, params: SqlParam[] = []) {
          const result = await client.query(bindSql("postgresql", sql), params);
          return { affectedRows: result.rowCount ?? 0 };
        },
        async transaction<R>(inner: (nested: Db) => Promise<R>) {
          return inner(tx);
        },
        async close() {
          client.release();
        },
      };
      try {
        await client.query("BEGIN");
        const value = await fn(tx);
        await client.query("COMMIT");
        return value;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };

  return db;
}

export async function ensurePostgresDatabase(config: ConnectionConfig): Promise<void> {
  const admin = new pg.Client({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: "postgres",
  });
  await admin.connect();
  try {
    const found = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [config.database]);
    if (found.rowCount === 0) {
      await admin.query(`CREATE DATABASE "${config.database.replace(/"/g, "")}"`);
    }
  } finally {
    await admin.end();
  }
}
