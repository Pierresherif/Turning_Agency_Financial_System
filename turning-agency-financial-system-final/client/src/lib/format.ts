/** Display helpers shared by every module. */

export const CURRENCY = (import.meta.env.VITE_CURRENCY as string) || "EGP";

export type PeriodKey = "month" | "quarter" | "half" | "year" | "all";

export const PERIOD_LABEL: Record<PeriodKey, string> = {
  month: "This month",
  quarter: "Last 3 months",
  half: "Last 6 months",
  year: "This year",
  all: "All time",
};

/** Turns a period choice into a concrete {from, to} range (YYYY-MM-DD), or {} for "all". */
export function periodRange(period: PeriodKey, anchor = new Date()): { from?: string; to?: string } {
  const y = anchor.getFullYear();
  const m = anchor.getMonth();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  switch (period) {
    case "month":
      return { from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) };
    case "quarter":
      return { from: iso(new Date(y, m - 2, 1)), to: iso(new Date(y, m + 1, 0)) };
    case "half":
      return { from: iso(new Date(y, m - 5, 1)), to: iso(new Date(y, m + 1, 0)) };
    case "year":
      return { from: iso(new Date(y, 0, 1)), to: iso(new Date(y, 11, 31)) };
    case "all":
    default:
      return {};
  }
}

export const money = (value: number | string | null | undefined, compact = false) => {
  const n = Number(value ?? 0);
  if (compact && Math.abs(n) >= 1000) {
    const units = [
      { v: 1e9, s: "b" },
      { v: 1e6, s: "m" },
      { v: 1e3, s: "k" },
    ];
    const u = units.find(u => Math.abs(n) >= u.v)!;
    return `${CURRENCY} ${(n / u.v).toFixed(Math.abs(n / u.v) >= 100 ? 0 : 1)}${u.s}`;
  }
  return `${CURRENCY} ${n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
};

export const num = (value: number | null | undefined, digits = 0) =>
  Number(value ?? 0).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const pct = (value: number | null | undefined) => `${Number(value ?? 0).toFixed(1)}%`;

export const dateLabel = (value?: string | Date | null) => {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(`${value.slice(0, 10)}T00:00:00`) : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};

export const monthLabel = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, 1).toLocaleDateString("en-GB", { month: "short" });
};

export const today = () => new Date().toISOString().slice(0, 10);

export const addDays = (days: number, from = new Date()) =>
  new Date(from.getTime() + days * 86400000).toISOString().slice(0, 10);

export const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  submitted: "Submitted",
  approved: "Approved",
  partially_paid: "Partially paid",
  paid: "Paid",
  overdue: "Overdue",
  cancelled: "Cancelled",
  new: "New",
  in_progress: "In progress",
  on_hold: "On hold",
  completed: "Completed",
};

export const statusTone = (status: string) => {
  switch (status) {
    case "paid":
    case "completed":
    case "approved":
      return "pill-teal";
    case "submitted":
    case "partially_paid":
    case "in_progress":
    case "on_hold":
      return "pill-amber";
    case "overdue":
    case "cancelled":
      return "pill-red";
    default:
      return "pill-slate";
  }
};

/** Client-side CSV export — required by the "authorized export" acceptance criteria. */
export function exportCsv(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.join(","), ...rows.map(r => headers.map(h => escape(r[h])).join(","))].join("\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filename}-${today()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
