import { escapeHtml, statusClass } from "./escape.js";
import type { DashboardData } from "../domain/dashboard.js";
import type { TenantRow } from "../domain/tenants.js";
import type { SearchHit } from "../domain/search.js";

export function dashboardPage(mallName: string, data: DashboardData): string {
  const figures = [
    { href: "/tenants", value: data.occupiedUnits, label: "Occupied units", alert: false },
    { href: "/licences?filter=expiring", value: data.licencesExpiring, label: "Licences expiring", alert: true },
    { href: "/leases?filter=ending", value: data.leasesEnding, label: "Leases ending", alert: false },
    { href: "/work-permits", value: data.openPermits, label: "Open permits", alert: false },
    { href: "/complaints", value: data.openComplaints, label: "Open complaints", alert: true },
  ]
    .map(
      (item) =>
        `<a class="figure${item.alert ? " alert" : ""}" href="${item.href}"><strong>${item.value}</strong><span>${escapeHtml(item.label)}</span></a>`,
    )
    .join("");

  const floors = data.occupancyByFloor
    .map(
      (row) => `<div class="bar-row"><span>${escapeHtml(row.name)}</span><div class="track"><i style="width:${row.percent}%"></i></div><span>${row.percent}%</span></div>`,
    )
    .join("");

  const maxExpiry = Math.max(1, ...data.expiries.map((row) => row.count));
  const expiries = data.expiries
    .map((row) => {
      const width = Math.round((row.count / maxExpiry) * 100);
      return `<div class="bar-row"><span>${escapeHtml(row.label)}</span><div class="track"><i style="width:${width}%"></i></div><span>${row.count}</span></div>`;
    })
    .join("");

  const actions = data.needsAction
    .map(
      (row, index) => `<tr class="${index === 0 ? "selected" : ""}" data-href="${escapeHtml(row.href)}"><td>${escapeHtml(row.record)}</td><td>${escapeHtml(row.nextStep)}</td><td class="${statusClass(row.status)}">${escapeHtml(row.status)}</td></tr>`,
    )
    .join("");

  return `<section class="page-head"><div><h1>Today</h1><p class="scope">${escapeHtml(mallName)}</p></div></section>
  <div class="figures">${figures}</div>
  <div class="charts">
    <section class="panel"><h2>Occupancy by floor</h2>${floors}</section>
    <section class="panel"><h2>Expiring in ${data.windowDays} days</h2>${expiries}</section>
  </div>
  <section class="panel">
    <h2>Needs action</h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Record</th><th>Next step</th><th>Status</th></tr></thead>
        <tbody>${actions}</tbody>
      </table>
    </div>
  </section>
  <script src="/app.js"></script>`;
}

export function tenantsPage(mallName: string, rows: TenantRow[], search: string, selectedId?: string): string {
  const selected = rows.find((row) => row.occupancyId === selectedId) ?? rows[0];
  const body = rows
    .map((row) => {
      const selectedClass = selected && row.occupancyId === selected.occupancyId ? " selected" : "";
      return `<tr class="${selectedClass}" data-href="/tenants?q=${encodeURIComponent(search)}&id=${encodeURIComponent(row.occupancyId)}">
        <td>${escapeHtml(row.brand)}</td>
        <td>${escapeHtml(row.legalName)}</td>
        <td>${escapeHtml(row.unit)}</td>
        <td class="${statusClass(row.licence)}">${escapeHtml(row.licence)}</td>
        <td class="${statusClass(row.insurance)}">${escapeHtml(row.insurance)}</td>
      </tr>`;
    })
    .join("");

  const inspector = selected
    ? `<aside class="inspector">
        <h2>${escapeHtml(selected.brand)}</h2>
        <dl>
          <dt>Unit</dt><dd>${escapeHtml(selected.unit)}</dd>
          <dt>Contact</dt><dd>${escapeHtml(selected.contact)}</dd>
          <dt>Licence</dt><dd class="${statusClass(selected.licence)}">${escapeHtml(selected.licence)}</dd>
          <dt>Lease end</dt><dd>${escapeHtml(selected.leaseEnd)}</dd>
        </dl>
        <a class="primary" href="/tenants/${escapeHtml(selected.occupancyId)}">Open tenant</a>
      </aside>`
    : `<aside class="inspector"><p class="empty">No tenant selected.</p></aside>`;

  return `<section class="page-head">
      <div><h1>Tenants</h1><p class="scope">${escapeHtml(mallName)}</p></div>
      <a class="primary" href="/tenants/new">Add tenant</a>
    </section>
    <form class="page-search" method="get" action="/tenants">
      <label>Search this page <input name="q" value="${escapeHtml(search)}" placeholder="Saffron"></label>
    </form>
    <div class="list-layout">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Brand</th><th>Legal name</th><th>Unit</th><th>Licence</th><th>Insurance</th></tr></thead>
          <tbody>${body || `<tr><td colspan="5" class="empty">No tenants match this page.</td></tr>`}</tbody>
        </table>
      </div>
      ${inspector}
    </div>
    <script src="/app.js"></script>`;
}

export function tenantRecordPage(row: TenantRow): string {
  return `<section class="page-head">
      <div><h1>${escapeHtml(row.brand)}</h1><p class="scope">${escapeHtml(row.legalName)}</p></div>
    </section>
    <section class="panel record">
      <dl>
        <dt>Unit</dt><dd>${escapeHtml(row.unit)}</dd>
        <dt>Contact</dt><dd>${escapeHtml(row.contact)}</dd>
        <dt>Licence</dt><dd class="${statusClass(row.licence)}">${escapeHtml(row.licence)}</dd>
        <dt>Insurance</dt><dd class="${statusClass(row.insurance)}">${escapeHtml(row.insurance)}</dd>
        <dt>Lease end</dt><dd>${escapeHtml(row.leaseEnd)}</dd>
      </dl>
    </section>
    <p><a class="quiet-link" href="/tenants">Tenants</a></p>`;
}

export function searchPage(query: string, hits: SearchHit[]): string {
  const rows = hits
    .map(
      (hit) =>
        `<tr data-href="${escapeHtml(hit.href)}"><td>${escapeHtml(hit.type)}</td><td>${escapeHtml(hit.title)}</td><td>${escapeHtml(hit.detail)}</td></tr>`,
    )
    .join("");
  return `<section class="page-head"><div><h1>Search</h1><p class="scope">${escapeHtml(query)}</p></div></section>
    <div class="table-wrap"><table>
      <thead><tr><th>Type</th><th>Record</th><th>Detail</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="3" class="empty">No records match this search.</td></tr>`}</tbody>
    </table></div>
    <script src="/app.js"></script>`;
}

export function simpleTable(title: string, mallName: string, headers: string[], rows: string[][]): string {
  const head = headers.map((item) => `<th>${escapeHtml(item)}</th>`).join("");
  const body = rows
    .map((row) => `<tr>${row.map((cell, index) => `<td class="${index === row.length - 1 ? statusClass(cell) : ""}">${escapeHtml(cell)}</td>`).join("")}</tr>`)
    .join("");
  return `<section class="page-head"><div><h1>${escapeHtml(title)}</h1><p class="scope">${escapeHtml(mallName)}</p></div></section>
    <div class="table-wrap"><table><thead><tr>${head}</tr></thead>
    <tbody>${body || `<tr><td colspan="${headers.length}" class="empty">No records in this view.</td></tr>`}</tbody>
    </table></div>`;
}
