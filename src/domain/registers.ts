import type { Db } from "../db/types.js";
import { expiryLabel, formatDisplayDate } from "./compliance.js";

async function windowDays(db: Db): Promise<number> {
  const settings = await db.query<{ expiry_window_days: number }>(
    "SELECT expiry_window_days FROM settings WHERE id = 1",
  );
  return Number(settings[0]?.expiry_window_days ?? 60);
}

export async function listLicences(db: Db, organisationId: string, mallId: string, filter?: string) {
  const days = await windowDays(db);
  const rows = await db.query<Record<string, unknown>>(
    `SELECT l.licence_no, l.expiry_date, b.name AS brand, u.code AS unit_code
     FROM licences l
     LEFT JOIN occupancies o ON o.id = l.occupancy_id
     LEFT JOIN brands b ON b.id = o.brand_id
     LEFT JOIN units u ON u.id = o.unit_id
     WHERE l.organisation_id = ? AND l.mall_id = ?
     ORDER BY l.expiry_date`,
    [organisationId, mallId],
  );
  return rows
    .map((row) => ({
      licenceNo: String(row.licence_no),
      brand: row.brand ? String(row.brand) : "—",
      unit: row.unit_code ? String(row.unit_code) : "—",
      expiry: formatDisplayDate(String(row.expiry_date)),
      status: expiryLabel(String(row.expiry_date), days),
    }))
    .filter((row) => (filter === "expiring" ? row.status === "Expiring" || row.status === "Expired" : true));
}

export async function listLeases(db: Db, organisationId: string, mallId: string, filter?: string) {
  const days = await windowDays(db);
  const rows = await db.query<Record<string, unknown>>(
    `SELECT lr.reference_no, lr.end_date, b.name AS brand, u.code AS unit_code
     FROM lease_references lr
     JOIN occupancies o ON o.id = lr.occupancy_id
     JOIN brands b ON b.id = o.brand_id
     JOIN units u ON u.id = o.unit_id
     WHERE lr.organisation_id = ? AND o.mall_id = ? AND o.status = 'active'
     ORDER BY lr.end_date`,
    [organisationId, mallId],
  );
  return rows
    .map((row) => ({
      reference: String(row.reference_no),
      brand: String(row.brand),
      unit: String(row.unit_code),
      end: formatDisplayDate(String(row.end_date)),
      status: expiryLabel(String(row.end_date), days),
    }))
    .filter((row) => (filter === "ending" ? row.status === "Expiring" || row.status === "Expired" : true));
}

export async function listSimple(
  db: Db,
  table: "work_permits" | "complaints" | "lost_found" | "enquiries" | "amc_contracts" | "units",
  organisationId: string,
  mallId: string,
) {
  if (table === "units") {
    return db.query<Record<string, unknown>>(
      `SELECT u.code, f.name AS floor_name, u.use_type
       FROM units u JOIN floors f ON f.id = u.floor_id
       WHERE u.organisation_id = ? AND u.mall_id = ?
       ORDER BY u.code`,
      [organisationId, mallId],
    );
  }
  if (table === "enquiries") {
    return db.query<Record<string, unknown>>(
      `SELECT reference_no, prospect_name, status FROM enquiries
       WHERE organisation_id = ? AND mall_id = ? ORDER BY reference_no`,
      [organisationId, mallId],
    );
  }
  if (table === "amc_contracts") {
    return db.query<Record<string, unknown>>(
      `SELECT reference_no, vendor_name, expiry_date, status FROM amc_contracts
       WHERE organisation_id = ? AND mall_id = ? ORDER BY expiry_date`,
      [organisationId, mallId],
    );
  }
  return db.query<Record<string, unknown>>(
    `SELECT reference_no, summary, status FROM ${table}
     WHERE organisation_id = ? AND mall_id = ? ORDER BY reference_no`,
    [organisationId, mallId],
  );
}

export async function alertCount(db: Db, organisationId: string, mallId: string): Promise<number> {
  const rows = await db.query<{ n: number }>(
    "SELECT COUNT(*) AS n FROM alerts WHERE organisation_id = ? AND (mall_id = ? OR mall_id IS NULL)",
    [organisationId, mallId],
  );
  return Number(rows[0]?.n ?? 0);
}
