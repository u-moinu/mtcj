import sql from "mssql";
import type { ConnectionConfig, Db, SqlParam } from "./types.js";
import { bindSql, normalizeRow } from "./sql.js";

function toRequest(conn: sql.ConnectionPool | sql.Transaction, sqlText: string, params: SqlParam[]) {
  const request = conn instanceof sql.Transaction ? new sql.Request(conn) : conn.request();
  params.forEach((value, index) => {
    request.input(`p${index}`, value);
  });
  return request.query(bindSql("sqlserver", sqlText));
}

export async function openSqlServer(config: ConnectionConfig): Promise<Db> {
  const pool = await new sql.ConnectionPool({
    server: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    options: { encrypt: false, trustServerCertificate: true },
    pool: { max: 8, min: 0 },
  }).connect();

  const db: Db = {
    engine: "sqlserver",
    async query<T extends object>(sqlText: string, params: SqlParam[] = []) {
      const result = await toRequest(pool, sqlText, params);
      return (result.recordset as T[]).map((row) => normalizeRow(row as Record<string, unknown>) as T);
    },
    async execute(sqlText: string, params: SqlParam[] = []) {
      const result = await toRequest(pool, sqlText, params);
      return { affectedRows: result.rowsAffected[0] ?? 0 };
    },
    async transaction<T>(fn: (tx: Db) => Promise<T>) {
      const transaction = new sql.Transaction(pool);
      await transaction.begin();
      const tx: Db = {
        engine: "sqlserver",
        async query<R extends object>(sqlText: string, params: SqlParam[] = []) {
          const result = await toRequest(transaction, sqlText, params);
          return (result.recordset as R[]).map((row) => normalizeRow(row as Record<string, unknown>) as R);
        },
        async execute(sqlText: string, params: SqlParam[] = []) {
          const result = await toRequest(transaction, sqlText, params);
          return { affectedRows: result.rowsAffected[0] ?? 0 };
        },
        async transaction<R>(inner: (nested: Db) => Promise<R>) {
          return inner(tx);
        },
        async close() {
          return;
        },
      };
      try {
        const value = await fn(tx);
        await transaction.commit();
        return value;
      } catch (error) {
        await transaction.rollback();
        throw error;
      }
    },
    async close() {
      await pool.close();
    },
  };

  return db;
}

export async function ensureSqlServerDatabase(config: ConnectionConfig): Promise<void> {
  const pool = await new sql.ConnectionPool({
    server: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: "master",
    options: { encrypt: false, trustServerCertificate: true },
  }).connect();
  try {
    const safe = config.database.replace(/]/g, "");
    await pool.request().query(`IF DB_ID(N'${safe}') IS NULL CREATE DATABASE [${safe}]`);
  } finally {
    await pool.close();
  }
}
