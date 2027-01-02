import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";
import type { ConnectionConfig } from "../db/types.js";
import type { Engine } from "../config.js";

export interface StoredSecret extends ConnectionConfig {}

interface SecretFile {
  entries: Record<string, StoredSecret>;
}

function readStore(): SecretFile {
  if (!fs.existsSync(config.secretStore)) return { entries: {} };
  return JSON.parse(fs.readFileSync(config.secretStore, "utf8")) as SecretFile;
}

function writeStore(store: SecretFile): void {
  fs.mkdirSync(path.dirname(config.secretStore), { recursive: true });
  fs.writeFileSync(config.secretStore, JSON.stringify(store, null, 2), { mode: 0o600 });
}

export function putSecret(ref: string, value: StoredSecret): void {
  const store = readStore();
  store.entries[ref] = value;
  writeStore(store);
}

export function getSecret(ref: string): StoredSecret {
  const store = readStore();
  const value = store.entries[ref];
  if (!value) throw new Error("Connection secret is not available");
  return value;
}

export function controlConnection(): ConnectionConfig {
  return {
    engine: config.control.engine,
    host: config.control.host,
    port: config.control.port,
    user: config.control.user,
    password: config.control.password,
    database: config.control.database,
  };
}

export function defaultOrgPort(engine: Engine): number {
  if (engine === "postgresql") return 5432;
  if (engine === "sqlserver") return 1433;
  return 3306;
}
