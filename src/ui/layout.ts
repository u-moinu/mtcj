import { escapeHtml } from "./escape.js";
import type { MallRecord, UserRecord } from "../domain/access.js";

export interface ShellContext {
  organisationName: string;
  mall: MallRecord;
  malls: MallRecord[];
  user: UserRecord;
  alerts: number;
  active: string;
  search?: string;
}

const NAV: { group: string; items: { href: string; label: string; key: string }[] }[] = [
  {
    group: "Directory",
    items: [
      { href: "/", label: "Dashboard", key: "dashboard" },
      { href: "/tenants", label: "Tenants", key: "tenants" },
      { href: "/contacts", label: "Contacts", key: "contacts" },
      { href: "/units", label: "Units", key: "units" },
      { href: "/leases", label: "Leases", key: "leases" },
    ],
  },
  {
    group: "Compliance",
    items: [
      { href: "/licences", label: "Licences", key: "licences" },
      { href: "/insurance", label: "Insurance", key: "insurance" },
      { href: "/amc", label: "AMC expiry", key: "amc" },
      { href: "/documents", label: "Documents", key: "documents" },
    ],
  },
  {
    group: "Service",
    items: [
      { href: "/enquiries", label: "Enquiries", key: "enquiries" },
      { href: "/complaints", label: "Complaints", key: "complaints" },
      { href: "/lost-found", label: "Lost and found", key: "lost-found" },
      { href: "/shop-locator", label: "Shop locator", key: "shop-locator" },
    ],
  },
  {
    group: "Operations",
    items: [
      { href: "/work-permits", label: "Work permits", key: "work-permits" },
      { href: "/gate-passes", label: "Gate passes", key: "gate-passes" },
      { href: "/incidents", label: "Incidents", key: "incidents" },
      { href: "/maintenance", label: "Maintenance", key: "maintenance" },
    ],
  },
  {
    group: "Manage",
    items: [
      { href: "/reports", label: "Reports", key: "reports" },
      { href: "/import", label: "Import", key: "import" },
      { href: "/masters", label: "Masters", key: "masters" },
      { href: "/users", label: "Users", key: "users" },
      { href: "/admin", label: "Admin", key: "admin" },
    ],
  },
];

export function loginPage(error?: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Tenant InfoSys</title>
  <link rel="stylesheet" href="/app.css">
</head>
<body class="signed-out">
  <aside class="login-rail"><strong>Tenant InfoSys</strong></aside>
  <main class="login-main">
    <form class="login-card" method="post" action="/login" autocomplete="on">
      ${error ? `<p class="form-error">${escapeHtml(error)}</p>` : ""}
      <label>Work email<input name="email" type="email" required autocomplete="username"></label>
      <label>Password<input name="password" type="password" required autocomplete="current-password"></label>
      <label>Authenticator code, if required<input name="code" type="text" inputmode="numeric" autocomplete="one-time-code"></label>
      <button type="submit">Sign in</button>
      <a class="quiet-link" href="/forgot">Forgotten password</a>
    </form>
  </main>
</body>
</html>`;
}

export function forgotPage(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Tenant InfoSys</title>
  <link rel="stylesheet" href="/app.css">
</head>
<body class="signed-out">
  <aside class="login-rail"><strong>Tenant InfoSys</strong></aside>
  <main class="login-main">
    <div class="login-card">
      <p>Ask your organisation administrator to reset the password.</p>
      <a class="quiet-link" href="/login">Sign in</a>
    </div>
  </main>
</body>
</html>`;
}

export function appShell(ctx: ShellContext, body: string): string {
  const mallOptions = ctx.malls
    .map(
      (mall) =>
        `<option value="${escapeHtml(mall.id)}"${mall.id === ctx.mall.id ? " selected" : ""}>${escapeHtml(mall.name)}</option>`,
    )
    .join("");
  const nav = NAV.map((group) => {
    const items = group.items
      .map((item) => {
        const current = item.key === ctx.active ? " current" : "";
        return `<a class="nav-item${current}" href="${item.href}">${escapeHtml(item.label)}</a>`;
      })
      .join("");
    return `<div class="nav-group"><div class="nav-label">${escapeHtml(group.group)}</div>${items}</div>`;
  }).join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Tenant InfoSys</title>
  <link rel="stylesheet" href="/app.css">
</head>
<body class="signed-in">
  <header class="topbar">
    <a class="brand" href="/">Tenant InfoSys</a>
    <form class="global-search" method="get" action="/search">
      <input name="q" value="${escapeHtml(ctx.search ?? "")}" placeholder="Search tenants, contacts, units" aria-label="Search tenants, contacts, units">
    </form>
    <div class="top-meta">
      <span>${escapeHtml(ctx.organisationName)}</span>
      <form method="post" action="/mall" class="mall-switch">
        <label class="sr-only" for="mall">Mall</label>
        <select id="mall" name="mallId" onchange="this.form.submit()">${mallOptions}</select>
      </form>
      <a href="/notifications">Alerts ${ctx.alerts}</a>
      <form method="post" action="/logout"><button class="user-link" type="submit">${escapeHtml(ctx.user.full_name)}</button></form>
    </div>
  </header>
  <div class="frame">
    <nav class="rail">${nav}</nav>
    <main class="work">${body}</main>
  </div>
</body>
</html>`;
}

export function emptyModule(title: string, mallName: string): string {
  return `<section class="page-head"><div><h1>${escapeHtml(title)}</h1><p class="scope">${escapeHtml(mallName)}</p></div></section>
  <p class="empty">No records in this view.</p>`;
}
