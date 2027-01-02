export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function statusClass(status: string): string {
  const value = status.toLowerCase();
  if (value === "expired" || value === "open") return "bad";
  if (value === "expiring" || value === "pending" || value === "under review" || value === "held") return "warn";
  if (value === "active" || value === "new") return "ok";
  return "";
}
