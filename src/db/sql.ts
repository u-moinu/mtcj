import type { Engine } from "../config.js";

export function placeholders(engine: Engine, count: number, start = 1): string {
  if (engine === "postgresql") {
    return Array.from({ length: count }, (_, i) => `$${start + i}`).join(", ");
  }
  if (engine === "sqlserver") {
    return Array.from({ length: count }, (_, i) => `@p${start + i - 1}`).join(", ");
  }
  return Array.from({ length: count }, () => "?").join(", ");
}

export function bindSql(engine: Engine, sql: string): string {
  if (engine === "mysql") return sql;
  let index = 0;
  return sql.replace(/\?/g, () => {
    index += 1;
    return engine === "postgresql" ? `$${index}` : `@p${index - 1}`;
  });
}

export function quoteIdent(engine: Engine, name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error("Invalid identifier");
  }
  if (engine === "mysql") return `\`${name}\``;
  if (engine === "sqlserver") return `[${name}]`;
  return `"${name}"`;
}

export function limitSql(engine: Engine, sql: string, limitPlaceholder = "?", offsetPlaceholder?: string): string {
  if (engine === "sqlserver") {
    const offset = offsetPlaceholder ?? "0";
    return `${sql} OFFSET ${offset} ROWS FETCH NEXT ${limitPlaceholder} ROWS ONLY`;
  }
  if (offsetPlaceholder) return `${sql} LIMIT ${limitPlaceholder} OFFSET ${offsetPlaceholder}`;
  return `${sql} LIMIT ${limitPlaceholder}`;
}

export function nowExpr(engine: Engine): string {
  if (engine === "postgresql") return "CURRENT_TIMESTAMP";
  if (engine === "sqlserver") return "SYSUTCDATETIME()";
  return "UTC_TIMESTAMP()";
}

export function boolType(engine: Engine): string {
  if (engine === "postgresql") return "BOOLEAN";
  if (engine === "sqlserver") return "BIT";
  return "TINYINT(1)";
}

export function textType(engine: Engine, length: number): string {
  if (engine === "sqlserver") return `NVARCHAR(${length})`;
  return `VARCHAR(${length})`;
}

export function longTextType(engine: Engine): string {
  if (engine === "sqlserver") return "NVARCHAR(MAX)";
  if (engine === "postgresql") return "TEXT";
  return "TEXT";
}

export function timestampType(engine: Engine): string {
  if (engine === "postgresql") return "TIMESTAMPTZ";
  if (engine === "sqlserver") return "DATETIME2";
  return "DATETIME";
}

export function dateType(_engine: Engine): string {
  return "DATE";
}

export function intType(engine: Engine): string {
  if (engine === "sqlserver") return "INT";
  return "INT";
}

export function normalizeRow<T extends Record<string, unknown>>(row: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (typeof value === "bigint") out[key] = Number(value);
    else if (Buffer.isBuffer(value) && value.length === 1) out[key] = value[0] === 1;
    else out[key] = value;
  }
  return out as T;
}

export function asBool(value: unknown): boolean {
  return value === true || value === 1 || value === "1";
}
