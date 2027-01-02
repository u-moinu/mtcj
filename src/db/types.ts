import type { Engine } from "../config.js";

export type { Engine };
export type SqlParam = string | number | boolean | Date | null;

export interface QueryResult {
  affectedRows: number;
}

export interface Db {
  engine: Engine;
  query<T extends object>(sql: string, params?: SqlParam[]): Promise<T[]>;
  execute(sql: string, params?: SqlParam[]): Promise<QueryResult>;
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export interface ConnectionConfig {
  engine: Engine;
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}
