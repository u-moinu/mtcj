import type { ConnectionConfig, Db } from "./types.js";
import { ensureMysqlDatabase, openMysql } from "./mysql.js";
import { ensurePostgresDatabase, openPostgres } from "./postgres.js";
import { ensureSqlServerDatabase, openSqlServer } from "./sqlserver.js";

export async function openDatabase(config: ConnectionConfig): Promise<Db> {
  if (config.engine === "mysql") return openMysql(config);
  if (config.engine === "postgresql") return openPostgres(config);
  return openSqlServer(config);
}

export async function ensureDatabase(config: ConnectionConfig): Promise<void> {
  if (config.engine === "mysql") {
    await ensureMysqlDatabase(config);
    return;
  }
  if (config.engine === "postgresql") {
    await ensurePostgresDatabase(config);
    return;
  }
  await ensureSqlServerDatabase(config);
}
