import mysql from "mysql2/promise";
import type { ConnectionConfig, Db, QueryResult, SqlParam } from "./types.js";
import { bindSql, normalizeRow } from "./sql.js";

export async function openMysql(config: ConnectionConfig, withDatabase = true): Promise<Db> {
  const pool = mysql.createPool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: withDatabase ? config.database : undefined,
    waitForConnections: true,
    connectionLimit: 8,
    namedPlaceholders: false,
    timezone: "Z",
    dateStrings: true,
  });

  const db: Db = {
    engine: "mysql",
    async query<T extends object>(sql: string, params: SqlParam[] = []) {
      const [rows] = await pool.query(bindSql("mysql", sql), params);
      return (rows as T[]).map((row) => normalizeRow(row as Record<string, unknown>) as T);
    },
    async execute(sql: string, params: SqlParam[] = []) {
      const [result] = await pool.query(bindSql("mysql", sql), params);
      const header = result as mysql.ResultSetHeader;
      return { affectedRows: header.affectedRows ?? 0 } satisfies QueryResult;
    },
    async transaction<T>(fn: (tx: Db) => Promise<T>) {
      const conn = await pool.getConnection();
      const tx: Db = {
        engine: "mysql",
        async query<R extends object>(sql: string, params: SqlParam[] = []) {
          const [rows] = await conn.query(sql, params);
          return (rows as R[]).map((row) => normalizeRow(row as Record<string, unknown>) as R);
        },
        async execute(sql: string, params: SqlParam[] = []) {
          const [result] = await conn.query(sql, params);
          return { affectedRows: (result as mysql.ResultSetHeader).affectedRows ?? 0 };
        },
        async transaction<R>(inner: (nested: Db) => Promise<R>) {
          return inner(tx);
        },
        async close() {
          conn.release();
        },
      };
      try {
        await conn.beginTransaction();
        const value = await fn(tx);
        await conn.commit();
        return value;
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
    },
    async close() {
      await pool.end();
    },
  };

  return db;
}

export async function ensureMysqlDatabase(config: ConnectionConfig): Promise<void> {
  const admin = await mysql.createConnection({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
  });
  try {
    await admin.query(
      `CREATE DATABASE IF NOT EXISTS \`${config.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } finally {
    await admin.end();
  }
}
