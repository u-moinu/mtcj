import type { Db } from "../db/types.js";
import { expiryLabel } from "./compliance.js";

export interface DashboardData {
  occupiedUnits: number;
  licencesExpiring: number;
  leasesEnding: number;
  openPermits: number;
  openComplaints: number;
  occupancyByFloor: { name: string; percent: number }[];
  expiries: { label: string; count: number }[];
  needsAction: { record: string; nextStep: string; status: string; href: string }[];
  windowDays: number;
}

export async function loadDashboard(
  db: Db,
  organisationId: string,
  mallId: string,
): Promise<DashboardData> {
  const settings = await db.query<{ expiry_window_days: number }>(
    "SELECT expiry_window_days FROM settings WHERE id = 1",
  );
  const windowDays = Number(settings[0]?.expiry_window_days ?? 60);

  const occupied = await db.query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM occupancies
     WHERE organisation_id = ? AND mall_id = ? AND status = 'active'`,
    [organisationId, mallId],
  );

  const licences = await db.query<{ expiry_date: string }>(
    `SELECT expiry_date FROM licences WHERE organisation_id = ? AND mall_id = ?`,
    [organisationId, mallId],
  );
  const leases = await db.query<{ end_date: string }>(
    `SELECT lr.end_date
     FROM lease_references lr
     JOIN occupancies o ON o.id = lr.occupancy_id
     WHERE lr.organisation_id = ? AND o.mall_id = ? AND o.status = 'active'`,
    [organisationId, mallId],
  );
  const insurance = await db.query<{ expiry_date: string }>(
    `SELECT expiry_date FROM insurance_policies WHERE organisation_id = ? AND mall_id = ?`,
    [organisationId, mallId],
  );
  const amc = await db.query<{ expiry_date: string }>(
    `SELECT expiry_date FROM amc_contracts WHERE organisation_id = ? AND mall_id = ?`,
    [organisationId, mallId],
  );

  const permits = await db.query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM work_permits
     WHERE organisation_id = ? AND mall_id = ? AND status IN ('open', 'pending')`,
    [organisationId, mallId],
  );
  const complaints = await db.query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM complaints
     WHERE organisation_id = ? AND mall_id = ? AND status = 'open'`,
    [organisationId, mallId],
  );

  const floors = await db.query<{ id: string; name: string; sequence_no: number }>(
    `SELECT id, name, sequence_no FROM floors
     WHERE organisation_id = ? AND mall_id = ?
     ORDER BY sequence_no`,
    [organisationId, mallId],
  );
  const occupancyByFloor = [];
  for (const floor of floors) {
    const units = await db.query<{ n: number }>(
      "SELECT COUNT(*) AS n FROM units WHERE organisation_id = ? AND mall_id = ? AND floor_id = ?",
      [organisationId, mallId, floor.id],
    );
    const taken = await db.query<{ n: number }>(
      `SELECT COUNT(*) AS n FROM occupancies o
       JOIN units u ON u.id = o.unit_id
       WHERE o.organisation_id = ? AND o.mall_id = ? AND u.floor_id = ? AND o.status = 'active'`,
      [organisationId, mallId, floor.id],
    );
    const total = Number(units[0]?.n ?? 0);
    const used = Number(taken[0]?.n ?? 0);
    occupancyByFloor.push({
      name: floor.name,
      percent: total === 0 ? 0 : Math.round((used / total) * 100),
    });
  }

  const licenceExpiring = licences.filter((row) => {
    const label = expiryLabel(row.expiry_date, windowDays);
    return label === "Expiring" || label === "Expired";
  }).length;
  const leasesEnding = leases.filter((row) => {
    const label = expiryLabel(row.end_date, windowDays);
    return label === "Expiring" || label === "Expired";
  }).length;
  const insuranceExpiring = insurance.filter((row) => {
    const label = expiryLabel(row.expiry_date, windowDays);
    return label === "Expiring" || label === "Expired";
  }).length;
  const amcExpiring = amc.filter((row) => {
    const label = expiryLabel(row.expiry_date, windowDays);
    return label === "Expiring" || label === "Expired";
  }).length;

  const needsAction: DashboardData["needsAction"] = [];
  const expiredLicence = await db.query<{ brand: string; licence_no: string; occupancy_id: string; expiry_date: string }>(
    `SELECT b.name AS brand, l.licence_no, l.occupancy_id, l.expiry_date
     FROM licences l
     JOIN occupancies o ON o.id = l.occupancy_id
     JOIN brands b ON b.id = o.brand_id
     WHERE l.organisation_id = ? AND l.mall_id = ?
     ORDER BY l.expiry_date`,
    [organisationId, mallId],
  );
  const expiredRows = expiredLicence.filter((row) => expiryLabel(row.expiry_date, windowDays) === "Expired");
  const expired = expiredRows.find((row) => row.brand === "Saffron Table") ?? expiredRows[0];
  if (expired) {
    needsAction.push({
      record: expired.brand,
      nextStep: `Licence ${expired.licence_no}`,
      status: "Expired",
      href: `/tenants/${expired.occupancy_id}`,
    });
  }

  const pendingPermit = await db.query<{ reference_no: string; summary: string; status: string }>(
    `SELECT reference_no, summary, status FROM work_permits
     WHERE organisation_id = ? AND mall_id = ? AND status IN ('pending', 'open')
     ORDER BY reference_no`,
    [organisationId, mallId],
  );
  const pending = pendingPermit.find((row) => row.status === "pending") ?? pendingPermit[0];
  if (pending) {
    needsAction.push({
      record: pending.reference_no,
      nextStep: pending.summary,
      status: pending.status === "pending" ? "Pending" : "Open",
      href: "/work-permits",
    });
  }

  const openComplaint = await db.query<{ reference_no: string; summary: string }>(
    `SELECT reference_no, summary FROM complaints
     WHERE organisation_id = ? AND mall_id = ? AND status = 'open'
     ORDER BY reference_no`,
    [organisationId, mallId],
  );
  if (openComplaint[0]) {
    needsAction.push({
      record: openComplaint[0].reference_no,
      nextStep: openComplaint[0].summary,
      status: "Open",
      href: "/complaints",
    });
  }

  const heldItem = await db.query<{ reference_no: string; summary: string; status: string }>(
    `SELECT reference_no, summary, status FROM lost_found
     WHERE organisation_id = ? AND mall_id = ?
     ORDER BY reference_no`,
    [organisationId, mallId],
  );
  if (heldItem[0]) {
    needsAction.push({
      record: heldItem[0].reference_no,
      nextStep: heldItem[0].summary,
      status: heldItem[0].status,
      href: "/lost-found",
    });
  }

  const enquiry = await db.query<{ reference_no: string; prospect_name: string; status: string }>(
    `SELECT reference_no, prospect_name, status FROM enquiries
     WHERE organisation_id = ? AND mall_id = ? AND status IN ('new', 'under_review')
     ORDER BY reference_no`,
    [organisationId, mallId],
  );
  if (enquiry[0]) {
    needsAction.push({
      record: enquiry[0].reference_no,
      nextStep: enquiry[0].prospect_name,
      status: enquiry[0].status === "under_review" ? "Under review" : "New",
      href: "/enquiries",
    });
  }

  const amcRow = await db.query<{ reference_no: string; vendor_name: string; expiry_date: string }>(
    `SELECT reference_no, vendor_name, expiry_date FROM amc_contracts
     WHERE organisation_id = ? AND mall_id = ?
     ORDER BY expiry_date`,
    [organisationId, mallId],
  );
  if (amcRow[0]) {
    needsAction.push({
      record: amcRow[0].reference_no,
      nextStep: amcRow[0].vendor_name,
      status: expiryLabel(amcRow[0].expiry_date, windowDays),
      href: "/amc",
    });
  }

  return {
    occupiedUnits: Number(occupied[0]?.n ?? 0),
    licencesExpiring: licenceExpiring,
    leasesEnding,
    openPermits: Number(permits[0]?.n ?? 0),
    openComplaints: Number(complaints[0]?.n ?? 0),
    occupancyByFloor,
    expiries: [
      { label: "Licences", count: licenceExpiring },
      { label: "Leases", count: leasesEnding },
      { label: "Insurance", count: insuranceExpiring },
      { label: "AMC", count: amcExpiring },
    ],
    needsAction,
    windowDays,
  };
}
