import type { Db } from "../db/types.js";

export interface SearchHit {
  type: string;
  title: string;
  detail: string;
  href: string;
}

export async function searchOrganisation(
  db: Db,
  organisationId: string,
  mallIds: string[],
  query: string,
): Promise<SearchHit[]> {
  const q = query.trim();
  if (!q || mallIds.length === 0) return [];
  const like = `%${q}%`;
  const hits: SearchHit[] = [];
  const mallPlaceholders = mallIds.map(() => "?").join(", ");

  const tenants = await db.query<Record<string, unknown>>(
    `SELECT o.id, b.name AS brand, e.legal_name, u.code AS unit_code, m.name AS mall_name
     FROM occupancies o
     JOIN brands b ON b.id = o.brand_id
     JOIN legal_entities e ON e.id = o.legal_entity_id
     JOIN units u ON u.id = o.unit_id
     JOIN malls m ON m.id = o.mall_id
     WHERE o.organisation_id = ? AND o.mall_id IN (${mallPlaceholders})
       AND (b.name LIKE ? OR e.legal_name LIKE ? OR u.code LIKE ?)
     ORDER BY b.name`,
    [organisationId, ...mallIds, like, like, like],
  );
  for (const row of tenants) {
    hits.push({
      type: "Tenant",
      title: String(row.brand),
      detail: `${row.legal_name} · ${row.unit_code} · ${row.mall_name}`,
      href: `/tenants/${row.id}`,
    });
  }

  const contacts = await db.query<Record<string, unknown>>(
    `SELECT DISTINCT c.id, c.full_name, c.mobile, c.email, o.id AS occupancy_id
     FROM contacts c
     JOIN contact_assignments ca ON ca.contact_id = c.id
     JOIN occupancies o ON o.id = ca.occupancy_id
     WHERE c.organisation_id = ? AND o.mall_id IN (${mallPlaceholders})
       AND (c.full_name LIKE ? OR c.mobile LIKE ? OR c.email LIKE ?)
     ORDER BY c.full_name`,
    [organisationId, ...mallIds, like, like, like],
  );
  for (const row of contacts) {
    hits.push({
      type: "Contact",
      title: String(row.full_name),
      detail: [row.mobile, row.email].filter(Boolean).join(" · "),
      href: `/tenants/${row.occupancy_id}`,
    });
  }

  const units = await db.query<Record<string, unknown>>(
    `SELECT u.id, u.code, m.name AS mall_name, f.name AS floor_name
     FROM units u
     JOIN malls m ON m.id = u.mall_id
     JOIN floors f ON f.id = u.floor_id
     WHERE u.organisation_id = ? AND u.mall_id IN (${mallPlaceholders}) AND u.code LIKE ?
     ORDER BY u.code`,
    [organisationId, ...mallIds, like],
  );
  for (const row of units) {
    hits.push({
      type: "Unit",
      title: String(row.code),
      detail: `${row.mall_name} · ${row.floor_name}`,
      href: `/units`,
    });
  }

  return hits.slice(0, 50);
}
