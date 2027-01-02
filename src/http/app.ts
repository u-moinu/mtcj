import express from "express";
import cookieParser from "cookie-parser";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Db } from "../db/types.js";
import { openOrganisationDb } from "../control/router.js";
import { assignedMalls, assertMallAccess, loadUser } from "../domain/access.js";
import { verifyPassword } from "../crypto/password.js";
import { verifyTotp } from "../crypto/totp.js";
import {
  clearSessionCookie,
  createSession,
  destroySession,
  readSession,
  sessionIdFromRequest,
  setSessionCookie,
  setSessionMall,
} from "../auth/session.js";
import { loadDashboard } from "../domain/dashboard.js";
import { getTenant, listTenants } from "../domain/tenants.js";
import { searchOrganisation } from "../domain/search.js";
import { alertCount, listLeases, listLicences, listSimple } from "../domain/registers.js";
import { appShell, emptyModule, forgotPage, loginPage, type ShellContext } from "../ui/layout.js";
import { dashboardPage, searchPage, simpleTable, tenantRecordPage, tenantsPage } from "../ui/pages.js";

const root = path.dirname(fileURLToPath(import.meta.url));

export function createApp(control: Db) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());
  app.use(cookieParser());
  app.use(express.static(path.resolve(root, "../../public")));

  app.get("/login", (_req, res) => {
    res.type("html").send(loginPage());
  });

  app.get("/forgot", (_req, res) => {
    res.type("html").send(forgotPage());
  });

  app.post("/login", async (req, res) => {
    const email = String(req.body.email ?? "").trim().toLowerCase();
    const password = String(req.body.password ?? "");
    const code = String(req.body.code ?? "");
    try {
      const index = await control.query<{ organisation_id: string; user_id: string }>(
        "SELECT organisation_id, user_id FROM login_index WHERE email = ?",
        [email],
      );
      if (!index[0]) {
        res.status(401).type("html").send(loginPage("Sign-in failed."));
        return;
      }
      const orgDb = await openOrganisationDb(control, index[0].organisation_id);
      const user = await loadUser(orgDb, index[0].organisation_id, index[0].user_id);
      if (!user || user.status !== "active" || !(await verifyPassword(password, user.password_hash))) {
        await writeAudit(orgDb, index[0].organisation_id, null, "sign_in_failed", "user", index[0].user_id, "Failed sign-in");
        res.status(401).type("html").send(loginPage("Sign-in failed."));
        return;
      }
      if (user.mfa_enabled) {
        if (!user.mfa_secret || !verifyTotp(user.mfa_secret, code)) {
          res.status(401).type("html").send(loginPage("Sign-in failed."));
          return;
        }
      }
      const malls = await assignedMalls(orgDb, user.organisation_id, user.id);
      const session = await createSession(control, user.organisation_id, user.id, user.session_hours, malls[0]?.id ?? null);
      await writeAudit(orgDb, user.organisation_id, user.id, "sign_in", "user", user.id, "Signed in");
      setSessionCookie(res, session.id, user.session_hours);
      res.redirect("/");
    } catch {
      res.status(401).type("html").send(loginPage("Sign-in failed."));
    }
  });

  app.post("/logout", async (req, res) => {
    await destroySession(control, sessionIdFromRequest(req));
    clearSessionCookie(res);
    res.redirect("/login");
  });

  app.use(async (req, res, next) => {
    if (req.path === "/login" || req.path === "/forgot") {
      next();
      return;
    }
    try {
      const session = await readSession(control, sessionIdFromRequest(req));
      if (!session) {
        if (req.path.startsWith("/api/")) {
          res.status(401).json({ error: "Sign in required" });
          return;
        }
        res.redirect("/login");
        return;
      }
      const orgDb = await openOrganisationDb(control, session.organisation_id);
      const user = await loadUser(orgDb, session.organisation_id, session.user_id);
      if (!user || user.status !== "active") {
        clearSessionCookie(res);
        res.redirect("/login");
        return;
      }
      const malls = await assignedMalls(orgDb, session.organisation_id, user.id);
      if (malls.length === 0) {
        res.status(403).type("html").send("No mall assignment.");
        return;
      }
      let mall = malls.find((item) => item.id === session.current_mall_id) ?? malls[0];
      if (session.current_mall_id && !malls.some((item) => item.id === session.current_mall_id)) {
        mall = malls[0];
        await setSessionMall(control, session.id, mall.id);
      }
      const organisation = await control.query<{ legal_name: string }>(
        "SELECT legal_name FROM organisations WHERE id = ?",
        [session.organisation_id],
      );
      res.locals.session = session;
      res.locals.orgDb = orgDb;
      res.locals.user = user;
      res.locals.malls = malls;
      res.locals.mall = mall;
      res.locals.organisationName = organisation[0]?.legal_name ?? "";
      next();
    } catch (error) {
      next(error);
    }
  });

  app.post("/mall", async (req, res) => {
    const mallId = String(req.body.mallId ?? "");
    await assertMallAccess(res.locals.orgDb, res.locals.session.organisation_id, res.locals.user.id, mallId);
    await setSessionMall(control, res.locals.session.id, mallId);
    res.redirect(req.get("referer") || "/");
  });

  async function shell(res: express.Response, active: string, search?: string): Promise<ShellContext> {
    return {
      organisationName: res.locals.organisationName,
      mall: res.locals.mall,
      malls: res.locals.malls,
      user: res.locals.user,
      alerts: await alertCount(res.locals.orgDb, res.locals.session.organisation_id, res.locals.mall.id),
      active,
      search,
    };
  }

  app.get("/", async (_req, res) => {
    const data = await loadDashboard(res.locals.orgDb, res.locals.session.organisation_id, res.locals.mall.id);
    res.type("html").send(appShell(await shell(res, "dashboard"), dashboardPage(res.locals.mall.name, data)));
  });

  app.get("/tenants", async (req, res) => {
    const search = String(req.query.q ?? "");
    const selectedId = typeof req.query.id === "string" ? req.query.id : undefined;
    const rows = await listTenants(res.locals.orgDb, res.locals.session.organisation_id, res.locals.mall.id, search);
    res.type("html").send(appShell(await shell(res, "tenants"), tenantsPage(res.locals.mall.name, rows, search, selectedId)));
  });

  app.get("/tenants/new", async (_req, res) => {
    res.type("html").send(appShell(await shell(res, "tenants"), emptyModule("Add tenant", res.locals.mall.name)));
  });

  app.get("/tenants/:id", async (req, res) => {
    const mallIds = res.locals.malls.map((mall: { id: string }) => mall.id);
    const row = await getTenant(res.locals.orgDb, res.locals.session.organisation_id, mallIds, req.params.id);
    if (!row) {
      res.status(404).type("html").send(appShell(await shell(res, "tenants"), `<p class="empty">Tenant is not available.</p>`));
      return;
    }
    res.type("html").send(appShell(await shell(res, "tenants"), tenantRecordPage(row)));
  });

  app.get("/search", async (req, res) => {
    const q = String(req.query.q ?? "");
    const mallIds = res.locals.malls.map((mall: { id: string }) => mall.id);
    const hits = await searchOrganisation(res.locals.orgDb, res.locals.session.organisation_id, mallIds, q);
    res.type("html").send(appShell(await shell(res, "", q), searchPage(q, hits)));
  });

  app.get("/licences", async (req, res) => {
    const rows = await listLicences(res.locals.orgDb, res.locals.session.organisation_id, res.locals.mall.id, String(req.query.filter ?? ""));
    res.type("html").send(
      appShell(
        await shell(res, "licences"),
        simpleTable("Licences", res.locals.mall.name, ["Licence", "Brand", "Unit", "Expiry", "Status"], rows.map((row) => [row.licenceNo, row.brand, row.unit, row.expiry, row.status])),
      ),
    );
  });

  app.get("/leases", async (req, res) => {
    const rows = await listLeases(res.locals.orgDb, res.locals.session.organisation_id, res.locals.mall.id, String(req.query.filter ?? ""));
    res.type("html").send(
      appShell(
        await shell(res, "leases"),
        simpleTable("Leases", res.locals.mall.name, ["Reference", "Brand", "Unit", "End", "Status"], rows.map((row) => [row.reference, row.brand, row.unit, row.end, row.status])),
      ),
    );
  });

  const modules: { path: string; key: string; title: string; table?: "work_permits" | "complaints" | "lost_found" | "enquiries" | "amc_contracts" | "units" }[] = [
    { path: "/units", key: "units", title: "Units", table: "units" },
    { path: "/enquiries", key: "enquiries", title: "Enquiries", table: "enquiries" },
    { path: "/complaints", key: "complaints", title: "Complaints", table: "complaints" },
    { path: "/lost-found", key: "lost-found", title: "Lost and found", table: "lost_found" },
    { path: "/work-permits", key: "work-permits", title: "Work permits", table: "work_permits" },
    { path: "/amc", key: "amc", title: "AMC expiry", table: "amc_contracts" },
    { path: "/contacts", key: "contacts", title: "Contacts" },
    { path: "/insurance", key: "insurance", title: "Insurance" },
    { path: "/documents", key: "documents", title: "Documents" },
    { path: "/shop-locator", key: "shop-locator", title: "Shop locator" },
    { path: "/gate-passes", key: "gate-passes", title: "Gate passes" },
    { path: "/incidents", key: "incidents", title: "Incidents" },
    { path: "/maintenance", key: "maintenance", title: "Maintenance" },
    { path: "/reports", key: "reports", title: "Reports" },
    { path: "/import", key: "import", title: "Import" },
    { path: "/masters", key: "masters", title: "Masters" },
    { path: "/users", key: "users", title: "Users" },
    { path: "/admin", key: "admin", title: "Admin" },
    { path: "/notifications", key: "", title: "Notifications" },
  ];

  for (const module of modules) {
    app.get(module.path, async (_req, res) => {
      if (module.table) {
        const rows = await listSimple(res.locals.orgDb, module.table, res.locals.session.organisation_id, res.locals.mall.id);
        const headers = Object.keys(rows[0] ?? { record: "" });
        res.type("html").send(
          appShell(
            await shell(res, module.key),
            simpleTable(module.title, res.locals.mall.name, headers, rows.map((row) => headers.map((header) => String(row[header] ?? "")))),
          ),
        );
        return;
      }
      res.type("html").send(appShell(await shell(res, module.key), emptyModule(module.title, res.locals.mall.name)));
    });
  }

  app.get("/api/session", (req, res) => {
    res.json({
      organisation: res.locals.organisationName,
      mall: res.locals.mall.name,
      user: res.locals.user.full_name,
    });
  });

  app.get("/api/dashboard", async (_req, res) => {
    const data = await loadDashboard(res.locals.orgDb, res.locals.session.organisation_id, res.locals.mall.id);
    res.json(data);
  });

  app.get("/api/tenants", async (req, res) => {
    const rows = await listTenants(
      res.locals.orgDb,
      res.locals.session.organisation_id,
      res.locals.mall.id,
      String(req.query.q ?? ""),
    );
    res.json({ tenants: rows });
  });

  app.get("/api/tenants/:id", async (req, res) => {
    const mallIds = res.locals.malls.map((mall: { id: string }) => mall.id);
    const row = await getTenant(res.locals.orgDb, res.locals.session.organisation_id, mallIds, req.params.id);
    if (!row) {
      res.status(404).json({ error: "Tenant is not available" });
      return;
    }
    res.json(row);
  });

  app.post("/api/mall", async (req, res) => {
    try {
      const mallId = String(req.body.mallId ?? "");
      await assertMallAccess(res.locals.orgDb, res.locals.session.organisation_id, res.locals.user.id, mallId);
      await setSessionMall(control, res.locals.session.id, mallId);
      res.json({ ok: true });
    } catch {
      res.status(403).json({ error: "Mall is not available" });
    }
  });

  app.get("/api/search", async (req, res) => {
    const mallIds = res.locals.malls.map((mall: { id: string }) => mall.id);
    const hits = await searchOrganisation(
      res.locals.orgDb,
      res.locals.session.organisation_id,
      mallIds,
      String(req.query.q ?? ""),
    );
    res.json({ hits });
  });

  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = typeof error === "object" && error && "status" in error ? Number((error as { status: number }).status) : 500;
    res.status(status || 500).json({ error: "Request failed" });
  });

  return app;
}

async function writeAudit(
  db: Db,
  organisationId: string,
  userId: string | null,
  action: string,
  recordType: string,
  recordId: string | null,
  summary: string,
) {
  const { newId } = await import("../ids.js");
  await db.execute(
    "INSERT INTO audit_events (id, organisation_id, actor_user_id, mall_id, action, record_type, record_id, summary, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [newId(), organisationId, userId, null, action, recordType, recordId, summary, new Date().toISOString().slice(0, 19).replace("T", " ")],
  );
}

