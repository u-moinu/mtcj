import dotenv from "dotenv";
import path from "node:path";

dotenv.config();

export type Engine = "mysql" | "postgresql" | "sqlserver";

export function parseEngine(value: string | undefined, fallback: Engine): Engine {
  const raw = (value ?? fallback).toLowerCase();
  if (raw === "mysql" || raw === "postgresql" || raw === "sqlserver") return raw;
  throw new Error(`Unsupported database engine: ${value}`);
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  sessionSecret: process.env.SESSION_SECRET ?? "dev-session-secret-change-me",
  cookieName: "mtcj_session",
  control: {
    engine: parseEngine(process.env.CONTROL_ENGINE, "mysql"),
    host: process.env.CONTROL_HOST ?? "127.0.0.1",
    port: Number(process.env.CONTROL_PORT ?? 3306),
    user: process.env.CONTROL_USER ?? "mtcj",
    password: process.env.CONTROL_PASSWORD ?? "mtcj_dev_local",
    database: process.env.CONTROL_DATABASE ?? "mtcj_control",
  },
  defaultOrgEngine: parseEngine(process.env.DEFAULT_ORG_ENGINE, "mysql"),
  documentRoot: path.resolve(process.env.DOCUMENT_ROOT ?? "./var/documents"),
  secretStore: path.resolve(process.env.SECRET_STORE ?? "./var/secrets.json"),
  mysqlAdmin: {
    host: process.env.CONTROL_HOST ?? "127.0.0.1",
    port: Number(process.env.CONTROL_PORT ?? 3306),
    user: process.env.CONTROL_USER ?? "mtcj",
    password: process.env.CONTROL_PASSWORD ?? "mtcj_dev_local",
  },
};
