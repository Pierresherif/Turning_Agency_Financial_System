import { useState } from "react";
import { Archive, Download, FileClock, KeyRound, Pencil, Plus, RotateCcw, Search, Wallet } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { dateLabel, exportCsv, money, periodRange, today, type PeriodKey } from "@/lib/format";
import { ROLE_LABEL, type Role } from "@/lib/permissions";
import { Empty, Field, FormGrid, Modal, PeriodPicker, Pill, Stat } from "@/components/finance/Ui";

const STATUSES = ["active", "on_leave", "terminated"] as const;
const STATUS_LABEL: Record<string, string> = { active: "Active", on_leave: "On leave", terminated: "Terminated" };

const empty = {
  name: "",
  nameAr: "",
  position: "",
  department: "",
  email: "",
  phone: "",
  nationalId: "",
  address: "",
  hireDate: today(),
  baseSalary: 0,
  paymentMethod: "Bank transfer",
  bankAccount: "",
  status: "active" as (typeof STATUSES)[number],
  notes: "",
};

const currentMonthKey = () => new Date().toISOString().slice(0, 7);

export default function Employees() {
  const utils = trpc.useUtils();
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(true);
  const [form, setForm] = useState<typeof empty | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [payFor, setPayFor] = useState<any | null>(null);
  const [statementId, setStatementId] = useState<number | null>(null);
  const [statementPeriod, setStatementPeriod] = useState<PeriodKey>("half");
  const [accessFor, setAccessFor] = useState<any | null>(null);
  const [accessRole, setAccessRole] = useState<Role>("user");
  const [accessPassword, setAccessPassword] = useState("");

  const employeesQuery = trpc.hr.employees.useQuery({ search: search || undefined });
  const lookups = trpc.settings.lookups.useQuery();
  const detail = trpc.hr.employee.useQuery({ id: detailId ?? 0 }, { enabled: detailId !== null });
  const range = periodRange(statementPeriod);
  const statement = trpc.hr.employeeStatement.useQuery(
    { id: statementId ?? 0, from: range.from, to: range.to },
    { enabled: statementId !== null }
  );

  const departments = (lookups.data ?? []).filter(l => l.category === "department" && l.active === 1);
  const paymentMethods = (lookups.data ?? []).filter(l => l.category === "paymentMethod" && l.active === 1);

  const [payment, setPayment] = useState({ periodMonth: currentMonthKey(), bonuses: 0, deductions: 0, paymentDate: today(), notes: "" });
  const [receiptImage, setReceiptImage] = useState<string | null>(null);
  const [receiptName, setReceiptName] = useState<string>("");
  const [viewReceipt, setViewReceipt] = useState<{ src: string; title: string } | null>(null);

  const refresh = () => {
    utils.hr.employees.invalidate();
    utils.hr.employee.invalidate();
    utils.hr.salaryPayments.invalidate();
    utils.finance.summary.invalidate();
    utils.finance.expenses.invalidate();
    utils.reports.invalidate();
  };

  const createEmployee = trpc.hr.createEmployee.useMutation({
    onSuccess: r => {
      toast.success(`Employee ${r.employeeCode} added`);
      setForm(null);
      refresh();
    },
    onError: e => toast.error(e.message),
  });

  const updateEmployee = trpc.hr.updateEmployee.useMutation({
    onSuccess: () => {
      toast.success("Employee updated");
      setForm(null);
      setEditingId(null);
      refresh();
    },
    onError: e => toast.error(e.message),
  });

  const setStatus = trpc.hr.setEmployeeStatus.useMutation({
    onSuccess: () => {
      toast.success("Status updated");
      refresh();
    },
    onError: e => toast.error(e.message),
  });

  const createSalaryPayment = trpc.hr.createSalaryPayment.useMutation({
    onSuccess: r => {
      toast.success(`Salary payment ${r.paymentCode} recorded`);
      setPayFor(null);
      setReceiptImage(null);
      setReceiptName("");
      refresh();
    },
    onError: e => toast.error(e.message),
  });

  const grantAccess = trpc.settings.grantEmployeeAccess.useMutation({
    onSuccess: () => {
      toast.success(`Access saved — ${ROLE_LABEL[accessRole]}`);
      setAccessFor(null);
      setAccessPassword("");
      utils.hr.employees.invalidate();
      utils.settings.users.invalidate();
    },
    onError: e => toast.error(e.message),
  });

  const revokeAccess = trpc.settings.revokeAccess.useMutation({
    onSuccess: () => {
      toast.success("Access revoked");
      utils.hr.employees.invalidate();
      utils.settings.users.invalidate();
    },
    onError: e => toast.error(e.message),
  });

  const rows = (employeesQuery.data ?? []) as any[];
  const visible = showArchived ? rows : rows.filter(e => e.status === "active");
  const totals = visible.reduce(
    (a, e) => ({
      monthlyPayroll: a.monthlyPayroll + (e.status === "active" ? e.baseSalary : 0),
      totalPaid: a.totalPaid + e.totalPaid,
    }),
    { monthlyPayroll: 0, totalPaid: 0 }
  );

  const openNew = () => {
    setEditingId(null);
    setForm({ ...empty, department: departments[0]?.name ?? "" });
  };

  const openEdit = (e: any) => {
    setEditingId(e.id);
    setForm({
      name: e.name,
      nameAr: e.nameAr ?? "",
      position: e.position ?? "",
      department: e.department ?? "",
      email: e.email ?? "",
      phone: e.phone ?? "",
      nationalId: e.nationalId ?? "",
      address: e.address ?? "",
      hireDate: e.hireDate ?? today(),
      baseSalary: e.baseSalary,
      paymentMethod: e.paymentMethod ?? "Bank transfer",
      bankAccount: e.bankAccount ?? "",
      status: e.status,
      notes: e.notes ?? "",
    });
  };

  const submit = () => {
    if (!form) return;
    if (form.name.trim().length < 2) return toast.error("Employee name is required");
    const payload = { ...form, email: form.email || undefined, baseSalary: Number(form.baseSalary) || 0 };
    if (editingId) updateEmployee.mutate({ id: editingId, ...payload });
    else createEmployee.mutate(payload);
  };

  const openPay = (e: any) => {
    setPayment({ periodMonth: currentMonthKey(), bonuses: 0, deductions: 0, paymentDate: today(), notes: "" });
    setReceiptImage(null);
    setReceiptName("");
    setPayFor(e);
  };

  const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5MB

  const handleReceiptSelect = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file");
      return;
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      toast.error("Image is too large — please use a photo under 5MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setReceiptImage(reader.result as string);
      setReceiptName(file.name);
    };
    reader.onerror = () => toast.error("Couldn't read that image, try another one");
    reader.readAsDataURL(file);
  };

  const netPreview = Number(payFor?.baseSalary ?? 0) + Number(payment.bonuses || 0) - Number(payment.deductions || 0);

  return (
    <div className="module-page">
      <div className="module-head">
        <div>
          <div className="eyebrow">Workspace / Employees</div>
          <h1>Team &amp; payroll</h1>
          <p>Every hire gets a permanent code. Record a salary payment each month and it flows straight into the P&amp;L.</p>
        </div>
        <div className="head-actions">
          <button className="ghost-button" onClick={() => exportCsv("employees", visible)}>
            <Download size={15} /> Export
          </button>
          <button className="primary-button" onClick={openNew}>
            <Plus size={17} /> New employee
          </button>
        </div>
      </div>

      <div className="module-summary">
        <Stat label="Team members" value={visible.length} />
        <Stat label="Monthly payroll (active)" value={money(totals.monthlyPayroll, true)} />
        <Stat label="Paid all-time" value={money(totals.totalPaid, true)} tone="teal" />
      </div>

      <div className="panel module-panel">
        <div className="module-toolbar">
          <div className="search-box">
            <Search size={15} />
            <input placeholder="Search name, code, position, department" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <label className="check-inline">
            <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} />
            Show on leave / terminated
          </label>
        </div>

        {employeesQuery.isLoading ? (
          <Empty message="Loading team…" />
        ) : visible.length === 0 ? (
          <Empty message="No employees yet." action={<button className="primary-button" onClick={openNew}><Plus size={16} /> New employee</button>} />
        ) : (
          <div className="module-table">
            <div className="module-row module-header cols-8">
              <span>Code</span>
              <span>Employee</span>
              <span>Department</span>
              <span>Base salary</span>
              <span>Last paid</span>
              <span>Paid all-time</span>
              <span>Access</span>
              <span>Actions</span>
            </div>
            {visible.map(e => (
              <div className={`module-row cols-8 ${e.status === "terminated" ? "row-voided" : ""}`} key={e.id}>
                <span className="claim-code">{e.employeeCode}</span>
                <span>
                  <b>{e.name}</b>
                  <small>{e.position ?? "—"}</small>
                </span>
                <span>{e.department ?? "—"}</span>
                <span className="amount">{money(e.baseSalary, true)}</span>
                <span>{e.lastPaid ? dateLabel(e.lastPaid) : "—"}</span>
                <span className="amount teal-text">{money(e.totalPaid, true)}</span>
                <span className="row-actions">
                  {e.accessRole ? (
                    <>
                      <em className="pill pill-teal">{ROLE_LABEL[e.accessRole as Role] ?? e.accessRole}</em>
                      <button
                        className="mini-button"
                        title="Change role"
                        onClick={() => {
                          setAccessRole(e.accessRole as Role);
                          setAccessPassword("");
                          setAccessFor(e);
                        }}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        className="mini-button danger"
                        title="Revoke access"
                        onClick={() => {
                          if (window.confirm(`Revoke ${e.name}'s access?`)) revokeAccess.mutate({ userId: e.userId });
                        }}
                      >
                        <Archive size={13} />
                      </button>
                    </>
                  ) : (
                    <button
                      className="mini-button"
                      title="Grant access"
                      onClick={() => {
                        setAccessRole("user");
                        setAccessPassword("");
                        setAccessFor(e);
                      }}
                    >
                      <KeyRound size={13} /> Grant
                    </button>
                  )}
                </span>
                <span className="row-actions">
                  <Pill status={e.status === "active" ? "approved" : e.status === "on_leave" ? "submitted" : "cancelled"} />
                  {e.status === "active" && (
                    <button className="mini-button" title="Record salary payment" onClick={() => openPay(e)}>
                      <Wallet size={13} />
                    </button>
                  )}
                  <button className="mini-button" title="Statement" onClick={() => setStatementId(e.id)}>
                    <FileClock size={13} />
                  </button>
                  <button className="mini-button" onClick={() => openEdit(e)} title="Edit">
                    <Pencil size={13} />
                  </button>
                  <button className="mini-button" onClick={() => setDetailId(e.id)}>View</button>
                  {e.status !== "terminated" ? (
                    <button className="mini-button" title="Mark as terminated" onClick={() => {
                      if (window.confirm(`Mark ${e.name} as terminated?`)) setStatus.mutate({ id: e.id, status: "terminated" });
                    }}>
                      <Archive size={13} />
                    </button>
                  ) : (
                    <button className="mini-button" title="Reactivate" onClick={() => setStatus.mutate({ id: e.id, status: "active" })}>
                      <RotateCcw size={13} />
                    </button>
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {form && (
        <Modal
          wide
          kicker={editingId ? "Edit record" : "HR"}
          title={editingId ? "Edit employee" : "New employee"}
          onClose={() => {
            setForm(null);
            setEditingId(null);
          }}
        >
          <FormGrid>
            <Field label="Full name (EN) *">
              <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Full name (AR)">
              <input value={form.nameAr} onChange={e => setForm({ ...form, nameAr: e.target.value })} />
            </Field>
            <Field label="Position / job title">
              <input value={form.position} onChange={e => setForm({ ...form, position: e.target.value })} />
            </Field>
            <Field label="Department">
              <select value={form.department} onChange={e => setForm({ ...form, department: e.target.value })}>
                <option value="">—</option>
                {departments.map(d => (
                  <option key={d.id}>{d.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Email">
              <input value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
            </Field>
            <Field label="Phone">
              <input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label="National ID">
              <input value={form.nationalId} onChange={e => setForm({ ...form, nationalId: e.target.value })} />
            </Field>
            <Field label="Hire date">
              <input type="date" value={form.hireDate} onChange={e => setForm({ ...form, hireDate: e.target.value })} />
            </Field>
            <Field label="Base monthly salary *">
              <input type="number" value={form.baseSalary} onChange={e => setForm({ ...form, baseSalary: Number(e.target.value) })} />
            </Field>
            <Field label="Payment method">
              <select value={form.paymentMethod} onChange={e => setForm({ ...form, paymentMethod: e.target.value })}>
                {paymentMethods.map(m => (
                  <option key={m.id}>{m.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Bank account">
              <input value={form.bankAccount} onChange={e => setForm({ ...form, bankAccount: e.target.value })} />
            </Field>
            <Field label="Status">
              <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value as any })}>
                {STATUSES.map(s => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Address" span>
              <input value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} />
            </Field>
            <Field label="Notes" span>
              <textarea rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
            </Field>
          </FormGrid>
          <button className="primary-button full" onClick={submit} disabled={createEmployee.isPending || updateEmployee.isPending}>
            {editingId ? "Save changes" : "Add employee"}
          </button>
        </Modal>
      )}

      {payFor && (
        <Modal kicker={payFor.employeeCode} title={`Pay ${payFor.name}`} onClose={() => setPayFor(null)}>
          <FormGrid>
            <Field label="Period (month) *">
              <input type="month" value={payment.periodMonth} onChange={e => setPayment({ ...payment, periodMonth: e.target.value })} />
            </Field>
            <Field label="Payment date">
              <input type="date" value={payment.paymentDate} onChange={e => setPayment({ ...payment, paymentDate: e.target.value })} />
            </Field>
            <Field label="Base salary" hint="Defaults to the employee's base salary">
              <input value={money(payFor.baseSalary)} disabled />
            </Field>
            <Field label="Bonuses">
              <input type="number" value={payment.bonuses} onChange={e => setPayment({ ...payment, bonuses: Number(e.target.value) })} />
            </Field>
            <Field label="Deductions">
              <input type="number" value={payment.deductions} onChange={e => setPayment({ ...payment, deductions: Number(e.target.value) })} />
            </Field>
            <Field label="Notes">
              <input value={payment.notes} onChange={e => setPayment({ ...payment, notes: e.target.value })} />
            </Field>
            <Field label="Payslip / receipt photo *" span hint="Required — a photo proving this payment was made">
              <input type="file" accept="image/*" onChange={e => handleReceiptSelect(e.target.files?.[0])} />
              {receiptImage && (
                <div className="receipt-preview">
                  <img src={receiptImage} alt="Receipt preview" />
                  <span>{receiptName}</span>
                  <button
                    type="button"
                    className="mini-button danger"
                    onClick={() => {
                      setReceiptImage(null);
                      setReceiptName("");
                    }}
                  >
                    Remove
                  </button>
                </div>
              )}
            </Field>
          </FormGrid>
          <div className="calc-strip">
            <span>
              Net pay <b>{money(netPreview)}</b>
            </span>
          </div>
          <button
            className="primary-button full"
            disabled={createSalaryPayment.isPending}
            onClick={() => {
              if (!receiptImage) {
                toast.error("Attach a photo of the payslip/receipt before recording this payment");
                return;
              }
              createSalaryPayment.mutate({
                employeeId: payFor.id,
                periodMonth: payment.periodMonth,
                bonuses: Number(payment.bonuses) || 0,
                deductions: Number(payment.deductions) || 0,
                paymentDate: payment.paymentDate,
                notes: payment.notes || undefined,
                attachmentUrl: receiptImage,
              });
            }}
          >
            Record payment
          </button>
        </Modal>
      )}

      {accessFor && (
        <Modal kicker={accessFor.employeeCode} title={`${accessFor.accessRole ? "Change role for" : "Grant access to"} ${accessFor.name}`} onClose={() => setAccessFor(null)}>
          <p className="muted-line">
            {accessFor.accessRole
              ? "Change their role, or set a new password to reset it. Leave the password blank to keep the current one."
              : "This creates a login account for them with a password. Their role controls which screens they can reach."}
          </p>
          <FormGrid>
            <Field label="Role" span>
              <select value={accessRole} onChange={e => setAccessRole(e.target.value as Role)}>
                {(Object.keys(ROLE_LABEL) as Role[]).map(r => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={accessFor.accessRole ? "New password (optional)" : "Password *"} span hint="At least 4 characters">
              <input
                type="password"
                value={accessPassword}
                onChange={e => setAccessPassword(e.target.value)}
                placeholder={accessFor.accessRole ? "Leave blank to keep current password" : ""}
              />
            </Field>
          </FormGrid>
          <button
            className="primary-button full"
            disabled={grantAccess.isPending}
            onClick={() => {
              if (!accessFor.accessRole && accessPassword.trim().length < 4) {
                return toast.error("Set a password (at least 4 characters) so this person can log in");
              }
              if (accessPassword && accessPassword.trim().length < 4) {
                return toast.error("Password must be at least 4 characters");
              }
              grantAccess.mutate({ employeeId: accessFor.id, role: accessRole, password: accessPassword || undefined });
            }}
          >
            {accessFor.accessRole ? "Save" : "Grant access"}
          </button>
        </Modal>
      )}

      {detailId !== null && (
        <Modal wide kicker="Employee profile" title={detail.data?.employee.name ?? "Loading…"} onClose={() => setDetailId(null)}>
          {detail.isLoading || !detail.data ? (
            <Empty message="Loading profile…" />
          ) : (
            <div className="detail-body">
              <div className="detail-grid">
                <div>
                  <span>Code</span>
                  <b>{detail.data.employee.employeeCode}</b>
                </div>
                <div>
                  <span>Position</span>
                  <b>{detail.data.employee.position ?? "—"}</b>
                </div>
                <div>
                  <span>Base salary</span>
                  <b>{money(detail.data.employee.baseSalary, true)}</b>
                </div>
                <div>
                  <span>Hired</span>
                  <b>{dateLabel(detail.data.employee.hireDate)}</b>
                </div>
              </div>
              <h3 className="detail-title">Payment history</h3>
              {(detail.data.payments as any[]).length === 0 ? (
                <p className="muted-line">No salary payments recorded yet.</p>
              ) : (
                <div className="mini-table">
                  {(detail.data.payments as any[]).map(p => (
                    <div key={p.id} className={p.voided ? "row-voided" : ""} style={{ gridTemplateColumns: ".8fr 1.4fr .9fr .9fr .7fr" }}>
                      <span className="claim-code">{p.periodMonth}</span>
                      <span>{dateLabel(p.paymentDate)}</span>
                      <span>{p.paymentCode}</span>
                      <span className="amount">{money(p.netAmount, true)}</span>
                      <span>
                        {p.attachmentUrl ? (
                          <button type="button" className="mini-button" onClick={() => setViewReceipt({ src: p.attachmentUrl, title: `${p.paymentCode} — ${p.periodMonth}` })}>
                            Receipt
                          </button>
                        ) : (
                          "—"
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Modal>
      )}

      {statementId !== null && (
        <Modal wide kicker="Payroll statement" title={statement.data?.employee.name ?? "Loading…"} onClose={() => setStatementId(null)}>
          <div className="statement-toolbar">
            <PeriodPicker value={statementPeriod} onChange={setStatementPeriod} />
            <button
              className="ghost-button"
              onClick={() =>
                exportCsv(
                  `payroll-${statement.data?.employee.employeeCode ?? statementId}`,
                  (statement.data?.payments ?? []).map((p: any) => ({
                    month: p.periodMonth,
                    date: p.paymentDate,
                    code: p.paymentCode,
                    base: p.baseSalary,
                    bonuses: p.bonuses,
                    deductions: p.deductions,
                    net: p.netAmount,
                  }))
                )
              }
            >
              <Download size={14} /> Export
            </button>
          </div>
          {statement.isLoading || !statement.data ? (
            <Empty message="Loading statement…" />
          ) : (
            <>
              <div className="statement-summary">
                <Stat label="Months paid" value={statement.data.monthsPaid} />
                <Stat label="Total paid" value={money(statement.data.totalPaid, true)} tone="teal" />
                <Stat label="Average net / month" value={money(statement.data.averageNet, true)} />
                <Stat label="Base salary" value={money(statement.data.employee.baseSalary, true)} />
              </div>
              {statement.data.payments.length === 0 ? (
                <Empty message="Nothing in this period." />
              ) : (
                <div className="statement-table">
                  <div className="statement-row statement-header" style={{ gridTemplateColumns: ".8fr .7fr .9fr .8fr .8fr .9fr .7fr" }}>
                    <span>Month</span>
                    <span>Date</span>
                    <span>Base</span>
                    <span>Bonuses</span>
                    <span>Deductions</span>
                    <span>Net paid</span>
                    <span>Receipt</span>
                  </div>
                  {(statement.data.payments as any[]).map(p => (
                    <div className="statement-row" style={{ gridTemplateColumns: ".8fr .7fr .9fr .8fr .8fr .9fr .7fr" }} key={p.id}>
                      <span className="claim-code">{p.periodMonth}</span>
                      <span>{dateLabel(p.paymentDate)}</span>
                      <span className="amount">{money(p.baseSalary, true)}</span>
                      <span className="amount teal-text">{p.bonuses ? `+${money(p.bonuses, true)}` : "—"}</span>
                      <span className="amount overdue">{p.deductions ? `-${money(p.deductions, true)}` : "—"}</span>
                      <span className="amount">{money(p.netAmount, true)}</span>
                      <span>
                        {p.attachmentUrl ? (
                          <button type="button" className="mini-button" onClick={() => setViewReceipt({ src: p.attachmentUrl, title: `${p.paymentCode} — ${p.periodMonth}` })}>
                            View
                          </button>
                        ) : (
                          "—"
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </Modal>
      )}
      {viewReceipt && (
        <Modal wide kicker="Payslip / receipt" title={viewReceipt.title} onClose={() => setViewReceipt(null)}>
          <div className="receipt-viewer">
            <img src={viewReceipt.src} alt="Payslip / receipt" />
          </div>
          <a className="ghost-button" href={viewReceipt.src} download={`${viewReceipt.title.replace(/[^\w-]+/g, "_")}.png`}>
            <Download size={14} /> Download image
          </a>
        </Modal>
      )}
    </div>
  );
}
