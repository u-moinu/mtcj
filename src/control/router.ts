import type { Db } from "../db/types.js";
import { openDatabase } from "../db/open.js";
import { getSecret } from "./secrets.js";
import type { Engine } from "../config.js";

export interface RoutingRow {
  organisation_id: string;
  engine: Engine;
  secret_ref: string;
  provisioning_state: string;
  routing_revision: number;
}

export interface OrganisationRow {
  id: string;
  legal_name: string;
  status: string;
}

const pools = new Map<string, { revision: number; db: Db }>();

export async function getOrganisation(control: Db, organisationId: string): Promise<OrganisationRow | null> {
  const rows = await control.query<OrganisationRow>(
    "SELECT id, legal_name, status FROM organisations WHERE id = ?",
    [organisationId],
  );
  return rows[0] ?? null;
}

export async function getRouting(control: Db, organisationId: string): Promise<RoutingRow | null> {
  const rows = await control.query<RoutingRow>(
    "SELECT organisation_id, engine, secret_ref, provisioning_state, routing_revision FROM organisation_routing WHERE organisation_id = ?",
    [organisationId],
  );
  return rows[0] ?? null;
}

export async function openOrganisationDb(control: Db, organisationId: string): Promise<Db> {
  const organisation = await getOrganisation(control, organisationId);
  if (!organisation || organisation.status !== "active") {
    throw Object.assign(new Error("Organisation is not available"), { status: 403 });
  }
  const routing = await getRouting(control, organisationId);
  if (!routing || routing.provisioning_state !== "ready") {
    throw Object.assign(new Error("Organisation store is not ready"), { status: 503 });
  }
  const cached = pools.get(organisationId);
  if (cached && cached.revision === routing.routing_revision) return cached.db;
  if (cached) {
    await cached.db.close();
    pools.delete(organisationId);
  }
  const secret = getSecret(routing.secret_ref);
  if (secret.engine !== routing.engine) {
    throw Object.assign(new Error("Organisation store is not ready"), { status: 503 });
  }
  const db = await openDatabase(secret);
  const identity = await db.query<{ organisation_id: string }>(
    "SELECT organisation_id FROM org_identity WHERE organisation_id = ?",
    [organisationId],
  );
  if (!identity[0]) {
    await db.close();
    throw Object.assign(new Error("Organisation store mismatch"), { status: 503 });
  }
  pools.set(organisationId, { revision: routing.routing_revision, db });
  return db;
}

export async function closeOrganisationPools(): Promise<void> {
  for (const entry of pools.values()) {
    await entry.db.close();
  }
  pools.clear();
}
