import type { Db } from "../db/types.js";
import { expiryLabel, formatDisplayDate } from "./compliance.js";

export interface TenantRow {
  occupancyId: string;
  brand: string;
  legalName: string;
  unit: string;
  licence: string;
  insurance: string;
  contact: string;
  leaseEnd: string;
  mallId: string;
}

async function windowDays(db: Db): Promise<number> {
  const settings = await db.query<{ expiry_window_days: number }>(
    "SELECT expiry_window_days FROM settings WHERE id = 1",
  );
  return Number(settings[0]?.expiry_window_days ?? 60);
}

export async function listTenants(
  db: Db,
  organisationId: string,
  mallId: string,
  search = "",
): Promise<TenantRow[]> {
  const days = await windowDays(db);
  const rows = await db.query<Record<string, unknown>>(
    `SELECT o.id AS occupancy_id, b.name AS brand, e.legal_name, u.code AS unit_code,
            l.expiry_date AS licence_expiry, i.expiry_date AS insurance_expiry,
            c.full_name AS contact_name, lr.end_date AS lease_end, o.mall_id
     FROM occupancies o
     JOIN brands b ON b.id = o.brand_id
     JOIN legal_entities e ON e.id = o.legal_entity_id
     JOIN units u ON u.id = o.unit_id
     LEFT JOIN licences l ON l.occupancy_id = o.id
     LEFT JOIN insurance_policies i ON i.occupancy_id = o.id
     LEFT JOIN contact_assignments ca ON ca.occupancy_id = o.id AND ca.is_primary = 1
     LEFT JOIN contacts c ON c.id = ca.contact_id
     LEFT JOIN lease_references lr ON lr.occupancy_id = o.id
     WHERE o.organisation_id = ? AND o.mall_id = ? AND o.status = 'active'
     ORDER BY b.name`,
    [organisationId, mallId],
  );

  const mapped = rows.map((row) => ({
    occupancyId: String(row.occupancy_id),
    brand: String(row.brand),
    legalName: String(row.legal_name),
    unit: String(row.unit_code),
    licence: expiryLabel(row.licence_expiry ? String(row.licence_expiry) : null, days),
    insurance: expiryLabel(row.insurance_expiry ? String(row.insurance_expiry) : null, days),
    contact: row.contact_name ? String(row.contact_name) : "—",
    leaseEnd: formatDisplayDate(row.lease_end ? String(row.lease_end) : null),
    mallId: String(row.mall_id),
  }));

  mapped.sort((a, b) => {
    const ai = DIRECTORY_ORDER.indexOf(a.brand);
    const bi = DIRECTORY_ORDER.indexOf(b.brand);
    if (ai !== -1 || bi !== -1) {
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    }
    return a.brand.localeCompare(b.brand);
  });

  const q = search.trim().toLowerCase();
  if (!q) return mapped;
  return mapped.filter((row) =>
    [row.brand, row.legalName, row.unit, row.contact].some((value) => value.toLowerCase().includes(q)),
  );
}

const DIRECTORY_ORDER = [
  "Saffron Table",
  "Noura Atelier",
  "Palm Circuit",
  "Kite & Loom",
  "Blue Dhow Books",
  "Marina Optics",
  "Qamar Coffee",
  "Cedar Pharmacy",
  "Dune Audio",
  "Mira Kids",
  "Harbour Spice",
  "Line & Form",
  "Silk Route Home",
  "North Quay Gym",
  "Amber Home",
  "Paper House",
  "Coastal Roast",
  "Gallery Nine",
  "Souk Lantern",
  "Pearl Clinic",
  "Falcon Cycles",
  "Lumen Watch",
];

export async function getTenant(
  db: Db,
  organisationId: string,
  mallIds: string[],
  occupancyId: string,
): Promise<TenantRow | null> {
  if (mallIds.length === 0) return null;
  const days = await windowDays(db);
  const rows = await db.query<Record<string, unknown>>(
    `SELECT o.id AS occupancy_id, b.name AS brand, e.legal_name, u.code AS unit_code,
            l.expiry_date AS licence_expiry, i.expiry_date AS insurance_expiry,
            c.full_name AS contact_name, lr.end_date AS lease_end, o.mall_id, o.status
     FROM occupancies o
     JOIN brands b ON b.id = o.brand_id
     JOIN legal_entities e ON e.id = o.legal_entity_id
     JOIN units u ON u.id = o.unit_id
     LEFT JOIN licences l ON l.occupancy_id = o.id
     LEFT JOIN insurance_policies i ON i.occupancy_id = o.id
     LEFT JOIN contact_assignments ca ON ca.occupancy_id = o.id AND ca.is_primary = 1
     LEFT JOIN contacts c ON c.id = ca.contact_id
     LEFT JOIN lease_references lr ON lr.occupancy_id = o.id
     WHERE o.id = ? AND o.organisation_id = ?`,
    [occupancyId, organisationId],
  );
  const row = rows[0];
  if (!row) return null;
  if (!mallIds.includes(String(row.mall_id))) return null;
  return {
    occupancyId: String(row.occupancy_id),
    brand: String(row.brand),
    legalName: String(row.legal_name),
    unit: String(row.unit_code),
    licence: expiryLabel(row.licence_expiry ? String(row.licence_expiry) : null, days),
    insurance: expiryLabel(row.insurance_expiry ? String(row.insurance_expiry) : null, days),
    contact: row.contact_name ? String(row.contact_name) : "—",
    leaseEnd: formatDisplayDate(row.lease_end ? String(row.lease_end) : null),
    mallId: String(row.mall_id),
  };
}
