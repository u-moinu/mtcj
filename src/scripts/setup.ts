import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";
import { ensureDatabase, openDatabase } from "../db/open.js";
import { applyControlSchema, applyOrgSchema } from "../db/schema.js";
import { controlConnection, defaultOrgPort, putSecret } from "../control/secrets.js";
import { hashPassword } from "../crypto/password.js";
import { newId } from "../ids.js";
import type { ConnectionConfig, Db } from "../db/types.js";
import { generateTotpSecret } from "../crypto/totp.js";

const TODAY = "2027-01-02";

const ROLES = [
  ["organisation_administrator", "Organisation administrator"],
  ["mall_manager", "Mall manager"],
  ["tenant_operations", "Tenant operations"],
  ["compliance", "Compliance"],
  ["leasing", "Leasing"],
  ["directory_reader", "Directory reader"],
  ["auditor", "Auditor"],
] as const;

interface NamedTenant {
  brand: string;
  legal: string;
  unit: string;
  licence: "Expired" | "Expiring" | "Active";
  insurance: "Expired" | "Expiring" | "Active";
  contact: string;
  leaseEnd: string;
  licenceNo: string;
}

const MARINA_TENANTS: NamedTenant[] = [
  { brand: "Saffron Table", legal: "Saffron Table LLC", unit: "GF-118", licence: "Expired", insurance: "Active", contact: "Omar Haddad", leaseEnd: "2028-06-30", licenceNo: "CN-109284" },
  { brand: "Noura Atelier", legal: "Noura Retail LLC", unit: "GF-204", licence: "Active", insurance: "Expired", contact: "Hana Farouk", leaseEnd: "2027-02-20", licenceNo: "CN-220111" },
  { brand: "Palm Circuit", legal: "Palm Circuit Electronics LLC", unit: "L1-090", licence: "Expired", insurance: "Expiring", contact: "Rami Nasser", leaseEnd: "2027-09-01", licenceNo: "CN-220112" },
  { brand: "Kite & Loom", legal: "Kite Loom Trading LLC", unit: "L1-042", licence: "Active", insurance: "Expired", contact: "Leila Karim", leaseEnd: "2028-01-15", licenceNo: "CN-220113" },
  { brand: "Blue Dhow Books", legal: "Blue Dhow LLC", unit: "L2-011", licence: "Expired", insurance: "Active", contact: "Samir Qasim", leaseEnd: "2027-02-12", licenceNo: "CN-220114" },
  { brand: "Marina Optics", legal: "Marina Optics LLC", unit: "GF-012", licence: "Expiring", insurance: "Active", contact: "Noor Aziz", leaseEnd: "2028-03-03", licenceNo: "CN-220115" },
  { brand: "Qamar Coffee", legal: "Qamar Hospitality LLC", unit: "GF-031", licence: "Active", insurance: "Active", contact: "Yousef Ali", leaseEnd: "2028-04-18", licenceNo: "CN-220116" },
  { brand: "Cedar Pharmacy", legal: "Cedar Health LLC", unit: "GF-008", licence: "Active", insurance: "Active", contact: "Mona Saleh", leaseEnd: "2028-02-02", licenceNo: "CN-220117" },
  { brand: "Dune Audio", legal: "Dune Audio LLC", unit: "L1-077", licence: "Active", insurance: "Expiring", contact: "Tariq Hamdan", leaseEnd: "2027-12-12", licenceNo: "CN-220118" },
  { brand: "Mira Kids", legal: "Mira Retail LLC", unit: "L2-028", licence: "Active", insurance: "Active", contact: "Rana Fadel", leaseEnd: "2028-05-05", licenceNo: "CN-220119" },
  { brand: "Harbour Spice", legal: "Harbour Spice LLC", unit: "GF-140", licence: "Expiring", insurance: "Active", contact: "Adel Mansour", leaseEnd: "2027-02-28", licenceNo: "CN-220120" },
  { brand: "Line & Form", legal: "Line Form LLC", unit: "L1-015", licence: "Active", insurance: "Active", contact: "Dina Rahal", leaseEnd: "2028-07-07", licenceNo: "CN-220121" },
  { brand: "Silk Route Home", legal: "Silk Route LLC", unit: "L2-055", licence: "Active", insurance: "Expiring", contact: "Farid Osman", leaseEnd: "2028-01-28", licenceNo: "CN-220122" },
  { brand: "North Quay Gym", legal: "North Quay Fitness LLC", unit: "L3-002", licence: "Active", insurance: "Active", contact: "Lina Habib", leaseEnd: "2028-08-08", licenceNo: "CN-220123" },
  { brand: "Amber Home", legal: "Amber Home LLC", unit: "GF-190", licence: "Active", insurance: "Active", contact: "Ziad Rahim", leaseEnd: "2027-12-01", licenceNo: "CN-220124" },
  { brand: "Paper House", legal: "Paper House LLC", unit: "L1-120", licence: "Expiring", insurance: "Active", contact: "Salma Idris", leaseEnd: "2028-03-19", licenceNo: "CN-220125" },
  { brand: "Coastal Roast", legal: "Coastal Roast LLC", unit: "GF-067", licence: "Active", insurance: "Active", contact: "Bilal Nader", leaseEnd: "2028-09-09", licenceNo: "CN-220126" },
  { brand: "Gallery Nine", legal: "Gallery Nine LLC", unit: "L2-019", licence: "Active", insurance: "Expired", contact: "Maya Cherif", leaseEnd: "2027-01-30", licenceNo: "CN-220127" },
  { brand: "Souk Lantern", legal: "Souk Lantern LLC", unit: "GF-155", licence: "Active", insurance: "Active", contact: "Hassan Darwish", leaseEnd: "2028-06-01", licenceNo: "CN-220128" },
  { brand: "Pearl Clinic", legal: "Pearl Clinic LLC", unit: "L1-060", licence: "Expiring", insurance: "Active", contact: "Reem Saab", leaseEnd: "2027-11-30", licenceNo: "CN-220129" },
  { brand: "Falcon Cycles", legal: "Falcon Cycles LLC", unit: "GF-044", licence: "Active", insurance: "Expiring", contact: "Nabil Jaber", leaseEnd: "2028-04-04", licenceNo: "CN-220130" },
  { brand: "Lumen Watch", legal: "Lumen Watch LLC", unit: "L2-070", licence: "Active", insurance: "Active", contact: "Carla Neme", leaseEnd: "2028-10-10", licenceNo: "CN-220131" },
];

function expiryDate(kind: "Expired" | "Expiring" | "Active"): string {
  if (kind === "Expired") return "2026-11-15";
  if (kind === "Expiring") return "2027-02-10";
  return "2028-05-20";
}

function orgConnection(database: string): ConnectionConfig {
  return {
    engine: "mysql",
    host: config.mysqlAdmin.host,
    port: defaultOrgPort("mysql"),
    user: config.mysqlAdmin.user,
    password: config.mysqlAdmin.password,
    database,
  };
}

async function resetMysqlDatabase(database: string): Promise<void> {
  const admin = await openDatabase({ ...orgConnection("mysql"), database: "mysql" });
  try {
    await admin.execute(`DROP DATABASE IF EXISTS \`${database}\``);
  } finally {
    await admin.close();
  }
  await ensureDatabase(orgConnection(database));
}

async function insert(db: Db, sql: string, params: (string | number | boolean | null)[]): Promise<void> {
  await db.execute(sql, params);
}

async function seedRoles(db: Db, organisationId: string): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  for (const [code, name] of ROLES) {
    const id = newId();
    ids[code] = id;
    await insert(db, "INSERT INTO roles (id, organisation_id, code, name) VALUES (?, ?, ?, ?)", [id, organisationId, code, name]);
  }
  return ids;
}

async function seedUser(
  db: Db,
  organisationId: string,
  roleId: string,
  email: string,
  fullName: string,
  password: string,
  mallIds: string[],
  options?: { mfa?: boolean; sessionHours?: number },
): Promise<string> {
  const id = newId();
  const secret = options?.mfa ? generateTotpSecret() : null;
  await insert(
    db,
    `INSERT INTO users (id, organisation_id, email, full_name, password_hash, role_id, status, session_hours, mfa_enabled, mfa_secret)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
    [id, organisationId, email, fullName, await hashPassword(password), roleId, options?.sessionHours ?? 8, options?.mfa ? 1 : 0, secret],
  );
  for (const mallId of mallIds) {
    await insert(db, "INSERT INTO user_mall_assignments (user_id, mall_id, organisation_id) VALUES (?, ?, ?)", [id, mallId, organisationId]);
  }
  return id;
}

const FILLER_BRANDS = [
  "Atlas Home", "Beacon Toys", "Coral Desk", "Drift Linen", "Elm & Oak", "Fable Books",
  "Grove Tea", "Helio Audio", "Iris Florals", "Jade Kitchen", "Keel Sports", "Lark Paper",
  "Maple & Co", "Nimble Kids", "Olive & Fig", "Pebble Bath", "Quartz Time", "Ridge Wear",
  "Sable Shoes", "Tide Optics", "Umber Home", "Vivid Paint", "Willow Desk", "Yarn House",
  "Zenith Gym", "Alder Cafe", "Bramble Bake", "Cinder Grill", "Daisy Market", "Ever Nest",
];

function fillerBrand(code: string): string {
  const index = Math.abs([...code].reduce((sum, char) => sum + char.charCodeAt(0), 0)) % FILLER_BRANDS.length;
  return `${FILLER_BRANDS[index]} ${code}`;
}

function floorForUnit(code: string): string {
  if (code.startsWith("GF")) return "Ground";
  if (code.startsWith("L1")) return "Level 1";
  if (code.startsWith("L2")) return "Level 2";
  if (code.startsWith("L3")) return "Level 3";
  return "Lower";
}

async function seedMarina(
  db: Db,
  organisationId: string,
  mallId: string,
): Promise<Record<string, string>> {
  const floors = [
    ["Ground", 1, 42, 39],
    ["Level 1", 2, 42, 37],
    ["Level 2", 3, 42, 34],
    ["Level 3", 4, 43, 32],
    ["Lower", 5, 43, 30],
  ] as const;
  const floorIds: Record<string, string> = {};
  const occupancyIds: Record<string, string> = {};
  const usedUnits = new Set(MARINA_TENANTS.map((item) => item.unit));

  for (const [name, sequence, total] of floors) {
    const floorId = newId();
    floorIds[name] = floorId;
    await insert(db, "INSERT INTO floors (id, organisation_id, mall_id, name, sequence_no) VALUES (?, ?, ?, ?, ?)", [
      floorId,
      organisationId,
      mallId,
      name,
      sequence,
    ]);
    const prefix = name === "Ground" ? "GF" : name === "Level 1" ? "L1" : name === "Level 2" ? "L2" : name === "Level 3" ? "L3" : "LW";
    for (let i = 1; i <= total; i += 1) {
      const code = `${prefix}-${String(i).padStart(3, "0")}`;
      if (usedUnits.has(code)) continue;
      await insert(
        db,
        "INSERT INTO units (id, organisation_id, mall_id, floor_id, code, zone_name, area_sqft, use_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [newId(), organisationId, mallId, floorId, code, "Main", 800, "Retail Shop"],
      );
    }
  }

  for (const tenant of MARINA_TENANTS) {
    const floorName = floorForUnit(tenant.unit);
    const unitId = newId();
    await insert(
      db,
      "INSERT INTO units (id, organisation_id, mall_id, floor_id, code, zone_name, area_sqft, use_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [unitId, organisationId, mallId, floorIds[floorName], tenant.unit, "Main", 920, "Retail Shop"],
    );
    occupancyIds[tenant.brand] = await occupy(db, organisationId, mallId, unitId, tenant);
  }

  const occupiedTarget = 172;
  let occupied = MARINA_TENANTS.length;
  for (const [name, , total, occupiedCount] of floors) {
    const prefix = name === "Ground" ? "GF" : name === "Level 1" ? "L1" : name === "Level 2" ? "L2" : name === "Level 3" ? "L3" : "LW";
    const namedOnFloor = MARINA_TENANTS.filter((item) => floorForUnit(item.unit) === name).length;
    let filled = namedOnFloor;
    for (let i = 1; i <= total && filled < occupiedCount && occupied < occupiedTarget; i += 1) {
      const code = `${prefix}-${String(i).padStart(3, "0")}`;
      if (usedUnits.has(code)) continue;
      const units = await db.query<{ id: string }>("SELECT id FROM units WHERE mall_id = ? AND code = ?", [mallId, code]);
      if (!units[0]) continue;
      const brand = fillerBrand(code);
      const licenceKind = occupied === 40 || occupied === 55 || occupied === 70 || occupied === 85 || occupied === 100 || occupied === 115 || occupied === 130 ? "Expiring" : "Active";
      const insuranceKind = occupied === 48 || occupied === 96 ? "Expiring" : "Active";
      const leaseEnd = occupied === 42 || occupied === 58 || occupied === 74 || occupied === 90 || occupied === 106 || occupied === 122 || occupied === 138 ? "2027-02-18" : "2028-12-31";
      await occupy(db, organisationId, mallId, units[0].id, {
        brand,
        legal: `${brand} LLC`,
        unit: code,
        licence: licenceKind,
        insurance: insuranceKind,
        contact: `Contact ${code}`,
        leaseEnd,
        licenceNo: `CN-${code}`,
      });
      filled += 1;
      occupied += 1;
    }
  }

  return occupancyIds;
}

async function occupy(
  db: Db,
  organisationId: string,
  mallId: string,
  unitId: string,
  tenant: NamedTenant,
): Promise<string> {
  const legalId = newId();
  const brandId = newId();
  const occupancyId = newId();
  const contactId = newId();
  await insert(db, "INSERT INTO legal_entities (id, organisation_id, parent_group_id, legal_name, status) VALUES (?, ?, NULL, ?, 'active')", [
    legalId,
    organisationId,
    tenant.legal,
  ]);
  await insert(db, "INSERT INTO brands (id, organisation_id, legal_entity_id, name) VALUES (?, ?, ?, ?)", [
    brandId,
    organisationId,
    legalId,
    tenant.brand,
  ]);
  await insert(
    db,
    "INSERT INTO occupancies (id, organisation_id, mall_id, unit_id, brand_id, legal_entity_id, status, start_date, end_date, vacated_date) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, NULL)",
    [occupancyId, organisationId, mallId, unitId, brandId, legalId, "2024-01-01", tenant.leaseEnd],
  );
  await insert(db, "INSERT INTO contacts (id, organisation_id, full_name, mobile, email, status) VALUES (?, ?, ?, ?, ?, 'active')", [
    contactId,
    organisationId,
    tenant.contact,
    "+971500000000",
    `${tenant.contact.toLowerCase().replace(/[^a-z]+/g, ".")}@example.test`,
  ]);
  await insert(
    db,
    "INSERT INTO contact_assignments (id, organisation_id, contact_id, occupancy_id, role_name, call_order, is_primary) VALUES (?, ?, ?, ?, 'leasing', 1, 1)",
    [newId(), organisationId, contactId, occupancyId],
  );
  await insert(
    db,
    "INSERT INTO lease_references (id, organisation_id, occupancy_id, reference_no, start_date, end_date, notice_date, status) VALUES (?, ?, ?, ?, ?, ?, NULL, 'active')",
    [newId(), organisationId, occupancyId, `LR-${tenant.unit}`, "2024-01-01", tenant.leaseEnd],
  );
  await insert(
    db,
    "INSERT INTO licences (id, organisation_id, mall_id, occupancy_id, legal_entity_id, licence_no, authority, issue_date, expiry_date, status) VALUES (?, ?, ?, ?, ?, ?, 'Dubai Economy and Tourism', '2024-01-01', ?, 'active')",
    [newId(), organisationId, mallId, occupancyId, legalId, tenant.licenceNo, expiryDate(tenant.licence)],
  );
  await insert(
    db,
    "INSERT INTO insurance_policies (id, organisation_id, mall_id, occupancy_id, legal_entity_id, policy_no, insurer, cover_type, start_date, expiry_date, status) VALUES (?, ?, ?, ?, ?, ?, 'Gulf Cover', 'Public liability', '2024-01-01', ?, 'active')",
    [newId(), organisationId, mallId, occupancyId, legalId, `PL-${tenant.unit}`, expiryDate(tenant.insurance)],
  );
  return occupancyId;
}

async function seedSmallMall(db: Db, organisationId: string, mallId: string, mallCode: string, brands: string[]): Promise<void> {
  const floorId = newId();
  await insert(db, "INSERT INTO floors (id, organisation_id, mall_id, name, sequence_no) VALUES (?, ?, ?, 'Ground', 1)", [
    floorId,
    organisationId,
    mallId,
  ]);
  let index = 1;
  for (const brand of brands) {
    const unitId = newId();
    const code = `${mallCode}-${String(index).padStart(3, "0")}`;
    await insert(
      db,
      "INSERT INTO units (id, organisation_id, mall_id, floor_id, code, zone_name, area_sqft, use_type) VALUES (?, ?, ?, ?, ?, 'Main', 700, 'Retail Shop')",
      [unitId, organisationId, mallId, floorId, code],
    );
    await occupy(db, organisationId, mallId, unitId, {
      brand,
      legal: `${brand} LLC`,
      unit: code,
      licence: "Active",
      insurance: "Active",
      contact: `${brand} Contact`,
      leaseEnd: "2028-12-31",
      licenceNo: `CN-${code}`,
    });
    index += 1;
  }
}

async function seedOps(db: Db, organisationId: string, mallId: string): Promise<void> {
  const permits = [
    ["WP-2040", "Security approval", "pending"],
    ["WP-2041", "Night works", "open"],
    ["WP-2042", "Ceiling access", "open"],
    ["WP-2043", "Loading bay", "pending"],
    ["WP-2044", "Facade clean", "open"],
    ["WP-2045", "Kiosk power", "open"],
  ];
  for (const [reference, summary, status] of permits) {
    await insert(db, "INSERT INTO work_permits (id, organisation_id, mall_id, reference_no, summary, status) VALUES (?, ?, ?, ?, ?, ?)", [
      newId(),
      organisationId,
      mallId,
      reference,
      summary,
      status,
    ]);
  }
  const complaints = [
    ["CMP-330", "Queue spill", "open"],
    ["CMP-331", "Air handling", "open"],
    ["CMP-332", "Lift delay", "open"],
    ["CMP-333", "Spill near atrium", "open"],
    ["CMP-334", "Noise after hours", "open"],
    ["CMP-335", "Wayfinding", "open"],
    ["CMP-336", "Washroom", "open"],
    ["CMP-337", "Trolley bay", "open"],
  ];
  for (const [reference, summary, status] of complaints) {
    await insert(db, "INSERT INTO complaints (id, organisation_id, mall_id, reference_no, summary, status) VALUES (?, ?, ?, ?, ?, ?)", [
      newId(),
      organisationId,
      mallId,
      reference,
      summary,
      status,
    ]);
  }
  await insert(db, "INSERT INTO lost_found (id, organisation_id, mall_id, reference_no, summary, status) VALUES (?, ?, ?, 'LF-90', 'Black handbag', 'Held')", [
    newId(),
    organisationId,
    mallId,
  ]);
  await insert(
    db,
    "INSERT INTO enquiries (id, organisation_id, mall_id, reference_no, prospect_name, status, opened_on) VALUES (?, ?, ?, 'ENQ-1842', 'Harbour Spice', 'under_review', ?)",
    [newId(), organisationId, mallId, TODAY],
  );
  const amcRows = [
    ["AMC-118", "Gulf Chill HVAC", "2027-02-01"],
    ["AMC-119", "Harbour Lifts", "2027-02-14"],
    ["AMC-120", "Quay Fire", "2027-02-22"],
    ["AMC-121", "Marina Clean", "2027-03-01"],
    ["AMC-122", "Atlas Power", "2028-06-01"],
  ];
  for (const [reference, vendor, expiry] of amcRows) {
    await insert(
      db,
      "INSERT INTO amc_contracts (id, organisation_id, mall_id, reference_no, vendor_name, expiry_date, status) VALUES (?, ?, ?, ?, ?, ?, 'active')",
      [newId(), organisationId, mallId, reference, vendor, expiry],
    );
  }
  for (let i = 1; i <= 6; i += 1) {
    await insert(db, "INSERT INTO alerts (id, organisation_id, mall_id, title, created_at) VALUES (?, ?, ?, ?, ?)", [
      newId(),
      organisationId,
      mallId,
      `Alert ${i}`,
      `${TODAY} 08:00:00`,
    ]);
  }
}

async function registerOrg(
  control: Db,
  organisationId: string,
  name: string,
  secretRef: string,
  connection: ConnectionConfig,
): Promise<void> {
  await insert(control, "INSERT INTO organisations (id, legal_name, status, created_at, suspension_reason) VALUES (?, ?, 'active', ?, NULL)", [
    organisationId,
    name,
    `${TODAY} 00:00:00`,
  ]);
  await insert(
    control,
    "INSERT INTO organisation_routing (organisation_id, engine, secret_ref, provisioning_state, routing_revision) VALUES (?, ?, ?, 'ready', 1)",
    [organisationId, connection.engine, secretRef],
  );
  putSecret(secretRef, connection);
}

export async function setup(): Promise<void> {
  fs.mkdirSync(config.documentRoot, { recursive: true });
  fs.mkdirSync(path.dirname(config.secretStore), { recursive: true });
  if (fs.existsSync(config.secretStore)) fs.unlinkSync(config.secretStore);

  if (config.control.engine !== "mysql") {
    throw new Error("This setup script provisions the local MySQL slice.");
  }

  await resetMysqlDatabase(config.control.database);
  await resetMysqlDatabase("mtcj_org_harbourline");
  await resetMysqlDatabase("mtcj_org_cedargate");

  const control = await openDatabase(controlConnection());
  await applyControlSchema(control);

  const harbourlineId = "11111111-1111-4111-8111-111111111111";
  const cedargateId = "22222222-2222-4222-8222-222222222222";
  const harbourConn = orgConnection("mtcj_org_harbourline");
  const cedarConn = orgConnection("mtcj_org_cedargate");

  await registerOrg(control, harbourlineId, "Harbourline Malls", "org-harbourline", harbourConn);
  await registerOrg(control, cedargateId, "Cedar Gate Properties", "org-cedargate", cedarConn);

  const harbour = await openDatabase(harbourConn);
  await applyOrgSchema(harbour);
  await insert(harbour, "INSERT INTO org_identity (organisation_id, legal_name) VALUES (?, ?)", [harbourlineId, "Harbourline Malls"]);
  await insert(harbour, "INSERT INTO settings (id, expiry_window_days, archived_contact_retention_days, enquiry_note_retention_days) VALUES (1, 60, 365, 365)", []);
  const harbourRoles = await seedRoles(harbour, harbourlineId);

  const mallNames = [
    ["Marina Quay", "MQ", 1],
    ["Creek Galleria", "CG", 2],
    ["Harbour Walk", "HW", 3],
    ["Palm Court", "PC", 4],
    ["Quay Market", "QM", 5],
  ] as const;
  const mallIds: Record<string, string> = {};
  for (const [name, code, sequence] of mallNames) {
    const id = newId();
    mallIds[name] = id;
    await insert(harbour, "INSERT INTO malls (id, organisation_id, name, code, sequence_no) VALUES (?, ?, ?, ?, ?)", [
      id,
      harbourlineId,
      name,
      code,
      sequence,
    ]);
  }

  await seedMarina(harbour, harbourlineId, mallIds["Marina Quay"]);
  await seedOps(harbour, harbourlineId, mallIds["Marina Quay"]);
  await seedSmallMall(harbour, harbourlineId, mallIds["Creek Galleria"], "CG", ["Creek Florist", "Galleria Toys"]);
  await seedSmallMall(harbour, harbourlineId, mallIds["Harbour Walk"], "HW", ["Walk Bakery"]);
  await seedSmallMall(harbour, harbourlineId, mallIds["Palm Court"], "PC", ["Court Tailor"]);
  await seedSmallMall(harbour, harbourlineId, mallIds["Quay Market"], "QM", ["Market Dates"]);

  const allHarbourMalls = Object.values(mallIds);
  const laylaId = await seedUser(
    harbour,
    harbourlineId,
    harbourRoles.organisation_administrator,
    "layla.rahman@harbourline.example",
    "Layla Rahman",
    "Harbourline!234",
    allHarbourMalls,
  );
  await seedUser(
    harbour,
    harbourlineId,
    harbourRoles.directory_reader,
    "nora.karim@harbourline.example",
    "Nora Karim",
    "Harbourline!234",
    [mallIds["Creek Galleria"]],
  );
  await seedUser(
    harbour,
    harbourlineId,
    harbourRoles.mall_manager,
    "mfa.user@harbourline.example",
    "MFA User",
    "Harbourline!234",
    [mallIds["Marina Quay"]],
    { mfa: true },
  );

  await insert(control, "INSERT INTO login_index (email, organisation_id, user_id) VALUES (?, ?, ?)", [
    "layla.rahman@harbourline.example",
    harbourlineId,
    laylaId,
  ]);
  const nora = await harbour.query<{ id: string }>("SELECT id FROM users WHERE email = ?", ["nora.karim@harbourline.example"]);
  const mfa = await harbour.query<{ id: string; mfa_secret: string }>("SELECT id, mfa_secret FROM users WHERE email = ?", ["mfa.user@harbourline.example"]);
  await insert(control, "INSERT INTO login_index (email, organisation_id, user_id) VALUES (?, ?, ?)", [
    "nora.karim@harbourline.example",
    harbourlineId,
    nora[0].id,
  ]);
  await insert(control, "INSERT INTO login_index (email, organisation_id, user_id) VALUES (?, ?, ?)", [
    "mfa.user@harbourline.example",
    harbourlineId,
    mfa[0].id,
  ]);
  fs.writeFileSync(path.resolve("var/mfa-demo-secret.txt"), `${mfa[0].mfa_secret}\n`, { mode: 0o600 });

  const cedar = await openDatabase(cedarConn);
  await applyOrgSchema(cedar);
  await insert(cedar, "INSERT INTO org_identity (organisation_id, legal_name) VALUES (?, ?)", [cedargateId, "Cedar Gate Properties"]);
  await insert(cedar, "INSERT INTO settings (id, expiry_window_days, archived_contact_retention_days, enquiry_note_retention_days) VALUES (1, 90, 180, 180)", []);
  const cedarRoles = await seedRoles(cedar, cedargateId);
  const cedarMall = newId();
  await insert(cedar, "INSERT INTO malls (id, organisation_id, name, code, sequence_no) VALUES (?, ?, 'Cedar Plaza', 'CP', 1)", [cedarMall, cedargateId]);
  await seedSmallMall(cedar, cedargateId, cedarMall, "CP", ["Cedar Pharmacy Two", "Gate Books", "Plaza Optics"]);
  const omarId = await seedUser(
    cedar,
    cedargateId,
    cedarRoles.organisation_administrator,
    "omar.nasser@cedargate.example",
    "Omar Nasser",
    "Cedargate!234",
    [cedarMall],
  );
  await insert(control, "INSERT INTO login_index (email, organisation_id, user_id) VALUES (?, ?, ?)", [
    "omar.nasser@cedargate.example",
    cedargateId,
    omarId,
  ]);

  const harbourCount = await harbour.query<{ n: number }>(
    "SELECT COUNT(*) AS n FROM occupancies WHERE mall_id = ? AND status = 'active'",
    [mallIds["Marina Quay"]],
  );
  process.stdout.write(`Seeded Harbourline Marina Quay occupancies: ${harbourCount[0]?.n}\n`);

  await harbour.close();
  await cedar.close();
  await control.close();
}

const invoked = process.argv[1] ?? "";
if (invoked.endsWith("setup.ts") || invoked.endsWith("setup.js")) {
  setup().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
