import type { Db } from "../db/types.js";
import { asBool } from "../db/sql.js";

export interface UserRecord {
  id: string;
  organisation_id: string;
  email: string;
  full_name: string;
  password_hash: string;
  role_id: string;
  status: string;
  session_hours: number;
  mfa_enabled: boolean;
  mfa_secret: string | null;
  role_code: string;
  role_name: string;
}

export interface MallRecord {
  id: string;
  name: string;
  code: string;
}

export async function loadUser(db: Db, organisationId: string, userId: string): Promise<UserRecord | null> {
  const rows = await db.query<Record<string, unknown>>(
    `SELECT u.id, u.organisation_id, u.email, u.full_name, u.password_hash, u.role_id, u.status,
            u.session_hours, u.mfa_enabled, u.mfa_secret, r.code AS role_code, r.name AS role_name
     FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE u.id = ? AND u.organisation_id = ?`,
    [userId, organisationId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    organisation_id: String(row.organisation_id),
    email: String(row.email),
    full_name: String(row.full_name),
    password_hash: String(row.password_hash),
    role_id: String(row.role_id),
    status: String(row.status),
    session_hours: Number(row.session_hours),
    mfa_enabled: asBool(row.mfa_enabled),
    mfa_secret: row.mfa_secret ? String(row.mfa_secret) : null,
    role_code: String(row.role_code),
    role_name: String(row.role_name),
  };
}

export async function loadUserByEmail(db: Db, organisationId: string, email: string): Promise<UserRecord | null> {
  const rows = await db.query<{ id: string }>(
    "SELECT id FROM users WHERE organisation_id = ? AND email = ?",
    [organisationId, email],
  );
  if (!rows[0]) return null;
  return loadUser(db, organisationId, rows[0].id);
}

export async function assignedMalls(db: Db, organisationId: string, userId: string): Promise<MallRecord[]> {
  return db.query<MallRecord>(
    `SELECT m.id, m.name, m.code
     FROM malls m
     JOIN user_mall_assignments a ON a.mall_id = m.id
     WHERE a.user_id = ? AND a.organisation_id = ? AND m.organisation_id = ?
     ORDER BY m.sequence_no, m.name`,
    [userId, organisationId, organisationId],
  );
}

export async function assertMallAccess(
  db: Db,
  organisationId: string,
  userId: string,
  mallId: string,
): Promise<MallRecord> {
  const malls = await assignedMalls(db, organisationId, userId);
  const mall = malls.find((item) => item.id === mallId);
  if (!mall) {
    throw Object.assign(new Error("Mall is not available"), { status: 403 });
  }
  return mall;
}

export function canExport(roleCode: string): boolean {
  return roleCode !== "directory_reader" && roleCode !== "auditor";
}
