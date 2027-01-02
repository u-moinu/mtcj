import type { Engine } from "../config.js";
import type { Db } from "./types.js";
import { boolType, dateType, longTextType, textType, timestampType } from "./sql.js";

function id(engine: Engine): string {
  return engine === "sqlserver" ? "CHAR(36)" : "CHAR(36)";
}

export async function tableExists(db: Db, name: string): Promise<boolean> {
  if (db.engine === "mysql") {
    const rows = await db.query<{ n: number }>(
      "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?",
      [name],
    );
    return Number(rows[0]?.n ?? 0) > 0;
  }
  if (db.engine === "postgresql") {
    const rows = await db.query<{ n: number }>(
      "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ?",
      [name],
    );
    return Number(rows[0]?.n ?? 0) > 0;
  }
  const rows = await db.query<{ n: number }>(
    "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_name = ?",
    [name],
  );
  return Number(rows[0]?.n ?? 0) > 0;
}

export async function applyControlSchema(db: Db): Promise<void> {
  const e = db.engine;
  const t = textType(e, 200);
  const ts = timestampType(e);
  const statements = [
    `CREATE TABLE IF NOT EXISTS organisations (
      id ${id(e)} PRIMARY KEY,
      legal_name ${t} NOT NULL,
      status ${textType(e, 32)} NOT NULL,
      created_at ${ts} NOT NULL,
      suspension_reason ${textType(e, 500)} NULL
    )`,
    `CREATE TABLE IF NOT EXISTS organisation_routing (
      organisation_id ${id(e)} PRIMARY KEY,
      engine ${textType(e, 32)} NOT NULL,
      secret_ref ${textType(e, 120)} NOT NULL,
      provisioning_state ${textType(e, 32)} NOT NULL,
      routing_revision INT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS login_index (
      email ${textType(e, 320)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      user_id ${id(e)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      user_id ${id(e)} NOT NULL,
      current_mall_id ${id(e)} NULL,
      created_at ${ts} NOT NULL,
      expires_at ${ts} NOT NULL
    )`,
  ];
  for (const sql of statements) {
    await db.execute(rewriteCreate(e, sql));
  }
}

export async function applyOrgSchema(db: Db): Promise<void> {
  const e = db.engine;
  const t = (n: number) => textType(e, n);
  const ts = timestampType(e);
  const d = dateType(e);
  const b = boolType(e);
  const lt = longTextType(e);
  const statements = [
    `CREATE TABLE IF NOT EXISTS org_identity (
      organisation_id ${id(e)} PRIMARY KEY,
      legal_name ${t(200)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS settings (
      id INT PRIMARY KEY,
      expiry_window_days INT NOT NULL,
      archived_contact_retention_days INT NOT NULL,
      enquiry_note_retention_days INT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS malls (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      name ${t(160)} NOT NULL,
      code ${t(32)} NOT NULL,
      sequence_no INT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS floors (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      mall_id ${id(e)} NOT NULL,
      name ${t(80)} NOT NULL,
      sequence_no INT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS units (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      mall_id ${id(e)} NOT NULL,
      floor_id ${id(e)} NOT NULL,
      code ${t(32)} NOT NULL,
      zone_name ${t(80)} NULL,
      area_sqft INT NULL,
      use_type ${t(80)} NULL
    )`,
    `CREATE TABLE IF NOT EXISTS parent_groups (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      name ${t(200)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS legal_entities (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      parent_group_id ${id(e)} NULL,
      legal_name ${t(200)} NOT NULL,
      status ${t(32)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS brands (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      legal_entity_id ${id(e)} NOT NULL,
      name ${t(200)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS contacts (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      full_name ${t(200)} NOT NULL,
      mobile ${t(40)} NULL,
      email ${t(320)} NULL,
      status ${t(32)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS occupancies (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      mall_id ${id(e)} NOT NULL,
      unit_id ${id(e)} NOT NULL,
      brand_id ${id(e)} NOT NULL,
      legal_entity_id ${id(e)} NOT NULL,
      status ${t(32)} NOT NULL,
      start_date ${d} NOT NULL,
      end_date ${d} NULL,
      vacated_date ${d} NULL
    )`,
    `CREATE TABLE IF NOT EXISTS contact_assignments (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      contact_id ${id(e)} NOT NULL,
      occupancy_id ${id(e)} NOT NULL,
      role_name ${t(80)} NOT NULL,
      call_order INT NOT NULL,
      is_primary ${b} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS lease_references (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      occupancy_id ${id(e)} NOT NULL,
      reference_no ${t(80)} NOT NULL,
      start_date ${d} NOT NULL,
      end_date ${d} NOT NULL,
      notice_date ${d} NULL,
      status ${t(32)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS licences (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      mall_id ${id(e)} NOT NULL,
      occupancy_id ${id(e)} NULL,
      legal_entity_id ${id(e)} NOT NULL,
      licence_no ${t(80)} NOT NULL,
      authority ${t(160)} NOT NULL,
      issue_date ${d} NULL,
      expiry_date ${d} NOT NULL,
      status ${t(32)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS insurance_policies (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      mall_id ${id(e)} NOT NULL,
      occupancy_id ${id(e)} NULL,
      legal_entity_id ${id(e)} NOT NULL,
      policy_no ${t(80)} NOT NULL,
      insurer ${t(160)} NOT NULL,
      cover_type ${t(80)} NOT NULL,
      start_date ${d} NULL,
      expiry_date ${d} NOT NULL,
      status ${t(32)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS enquiries (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      mall_id ${id(e)} NOT NULL,
      reference_no ${t(40)} NOT NULL,
      prospect_name ${t(200)} NOT NULL,
      status ${t(32)} NOT NULL,
      opened_on ${d} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS work_permits (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      mall_id ${id(e)} NOT NULL,
      reference_no ${t(40)} NOT NULL,
      summary ${t(200)} NOT NULL,
      status ${t(32)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS complaints (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      mall_id ${id(e)} NOT NULL,
      reference_no ${t(40)} NOT NULL,
      summary ${t(200)} NOT NULL,
      status ${t(32)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS lost_found (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      mall_id ${id(e)} NOT NULL,
      reference_no ${t(40)} NOT NULL,
      summary ${t(200)} NOT NULL,
      status ${t(32)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS amc_contracts (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      mall_id ${id(e)} NOT NULL,
      reference_no ${t(40)} NOT NULL,
      vendor_name ${t(200)} NOT NULL,
      expiry_date ${d} NOT NULL,
      status ${t(32)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS roles (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      code ${t(64)} NOT NULL,
      name ${t(120)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS users (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      email ${t(320)} NOT NULL,
      full_name ${t(160)} NOT NULL,
      password_hash ${t(120)} NOT NULL,
      role_id ${id(e)} NOT NULL,
      status ${t(32)} NOT NULL,
      session_hours INT NOT NULL,
      mfa_enabled ${b} NOT NULL,
      mfa_secret ${t(64)} NULL
    )`,
    `CREATE TABLE IF NOT EXISTS user_mall_assignments (
      user_id ${id(e)} NOT NULL,
      mall_id ${id(e)} NOT NULL,
      organisation_id ${id(e)} NOT NULL,
      PRIMARY KEY (user_id, mall_id)
    )`,
    `CREATE TABLE IF NOT EXISTS audit_events (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      actor_user_id ${id(e)} NULL,
      mall_id ${id(e)} NULL,
      action ${t(80)} NOT NULL,
      record_type ${t(80)} NOT NULL,
      record_id ${id(e)} NULL,
      summary ${lt} NULL,
      created_at ${ts} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS alerts (
      id ${id(e)} PRIMARY KEY,
      organisation_id ${id(e)} NOT NULL,
      mall_id ${id(e)} NULL,
      title ${t(200)} NOT NULL,
      created_at ${ts} NOT NULL
    )`,
  ];

  for (const sql of statements) {
    await db.execute(rewriteCreate(e, sql));
  }
}

function rewriteCreate(engine: Engine, sql: string): string {
  if (engine === "postgresql") {
    return sql.replace("CREATE TABLE IF NOT EXISTS", "CREATE TABLE IF NOT EXISTS");
  }
  if (engine === "sqlserver") {
    const match = sql.match(/CREATE TABLE IF NOT EXISTS\s+([A-Za-z0-9_]+)/);
    const table = match?.[1];
    if (!table) return sql;
    const body = sql.replace(/CREATE TABLE IF NOT EXISTS\s+[A-Za-z0-9_]+\s*/, "");
    return `IF OBJECT_ID(N'${table}', N'U') IS NULL CREATE TABLE ${table} ${body}`;
  }
  return sql;
}
