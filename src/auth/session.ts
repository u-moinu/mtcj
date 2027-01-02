import type { Request, Response } from "express";
import { config } from "../config.js";
import { newId } from "../ids.js";
import type { Db } from "../db/types.js";

export interface SessionRecord {
  id: string;
  organisation_id: string;
  user_id: string;
  current_mall_id: string | null;
  created_at: string;
  expires_at: string;
}

export async function createSession(
  control: Db,
  organisationId: string,
  userId: string,
  hours: number,
  mallId: string | null,
): Promise<SessionRecord> {
  const id = newId();
  const created = new Date();
  const expires = new Date(created.getTime() + hours * 60 * 60 * 1000);
  await control.execute(
    "INSERT INTO sessions (id, organisation_id, user_id, current_mall_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
    [id, organisationId, userId, mallId, toSqlDate(created), toSqlDate(expires)],
  );
  return {
    id,
    organisation_id: organisationId,
    user_id: userId,
    current_mall_id: mallId,
    created_at: created.toISOString(),
    expires_at: expires.toISOString(),
  };
}

export async function readSession(control: Db, sessionId: string | undefined): Promise<SessionRecord | null> {
  if (!sessionId) return null;
  const rows = await control.query<SessionRecord>(
    "SELECT id, organisation_id, user_id, current_mall_id, created_at, expires_at FROM sessions WHERE id = ?",
    [sessionId],
  );
  const session = rows[0];
  if (!session) return null;
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    await control.execute("DELETE FROM sessions WHERE id = ?", [sessionId]);
    return null;
  }
  return session;
}

export async function destroySession(control: Db, sessionId: string | undefined): Promise<void> {
  if (!sessionId) return;
  await control.execute("DELETE FROM sessions WHERE id = ?", [sessionId]);
}

export async function setSessionMall(control: Db, sessionId: string, mallId: string): Promise<void> {
  await control.execute("UPDATE sessions SET current_mall_id = ? WHERE id = ?", [mallId, sessionId]);
}

export function setSessionCookie(res: Response, sessionId: string, hours: number): void {
  res.cookie(config.cookieName, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    maxAge: hours * 60 * 60 * 1000,
    path: "/",
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(config.cookieName, { path: "/" });
}

export function sessionIdFromRequest(req: Request): string | undefined {
  const value = req.cookies?.[config.cookieName];
  return typeof value === "string" ? value : undefined;
}

function toSqlDate(value: Date): string {
  return value.toISOString().slice(0, 19).replace("T", " ");
}
