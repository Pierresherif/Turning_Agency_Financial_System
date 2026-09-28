import { X } from "lucide-react";
import type { ReactNode } from "react";
import { STATUS_LABEL, statusTone } from "@/lib/format";

export function Modal({
  title,
  kicker,
  onClose,
  children,
  wide,
}: {
  title: string;
  kicker?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal ${wide ? "modal-wide" : ""}`} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            {kicker && <div className="eyebrow">{kicker}</div>}
            <h2>{title}</h2>
          </div>
          <button type="button" onClick={onClose} className="icon-button" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({
  label,
  children,
  hint,
  span,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  span?: boolean;
}) {
  return (
    <label className={span ? "field field-span" : "field"}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <small className="field-hint">{hint}</small>}
    </label>
  );
}

export const FormGrid = ({ children }: { children: ReactNode }) => <div className="form-grid">{children}</div>;

export function Pill({ status }: { status: string }) {
  return <em className={`pill ${statusTone(status)}`}>{STATUS_LABEL[status] ?? status}</em>;
}

export function Empty({ message, action }: { message: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <p>{message}</p>
      {action}
    </div>
  );
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "teal" | "red" | "amber" }) {
  return (
    <div>
      <span>{label}</span>
      <strong className={tone ? `${tone}-text` : undefined}>{value}</strong>
    </div>
  );
}

export function Bar({ value, max, color }: { value: number; max: number; color?: string }) {
  const width = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="progress-line">
      <i style={{ width: `${width}%`, background: color ?? "#16c1b7" }} />
    </div>
  );
}

const PERIODS: { key: import("@/lib/format").PeriodKey; label: string }[] = [
  { key: "month", label: "Month" },
  { key: "quarter", label: "3 months" },
  { key: "half", label: "6 months" },
  { key: "year", label: "Year" },
  { key: "all", label: "All time" },
];

export function PeriodPicker({
  value,
  onChange,
}: {
  value: import("@/lib/format").PeriodKey;
  onChange: (p: import("@/lib/format").PeriodKey) => void;
}) {
  return (
    <div className="period-picker">
      {PERIODS.map(p => (
        <button key={p.key} className={value === p.key ? "period-active" : ""} onClick={() => onChange(p.key)} type="button">
          {p.label}
        </button>
      ))}
    </div>
  );
}
