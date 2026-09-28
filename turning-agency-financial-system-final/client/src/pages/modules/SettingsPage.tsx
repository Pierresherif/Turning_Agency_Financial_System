import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { dateLabel } from "@/lib/format";
import { Empty, Field, FormGrid, Modal } from "@/components/finance/Ui";

const CATEGORIES: { key: string; label: string; numeric?: boolean }[] = [
  { key: "department", label: "Departments" },
  { key: "clientType", label: "Client types" },
  { key: "industry", label: "Industries" },
  { key: "leadSource", label: "Lead sources" },
  { key: "paymentMethod", label: "Payment methods" },
  { key: "expenseCategory", label: "Expense categories" },
  { key: "vatRate", label: "VAT rates", numeric: true },
  { key: "accountManager", label: "Account managers" },
  { key: "salesRepresentative", label: "Sales representatives" },
];

const ROLES = ["admin", "finance", "account_manager", "sales", "management", "user"] as const;

const TABS = ["Master data", "Services", "Notifications", "Users & roles", "Audit log", "Data"] as const;

export default function SettingsPage() {
  const utils = trpc.useUtils();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Master data");
  const [category, setCategory] = useState(CATEGORIES[0].key);
  const [newValue, setNewValue] = useState("");
  const [newNumeric, setNewNumeric] = useState(0);
  const [serviceForm, setServiceForm] = useState<null | { name: string; nameAr: string; department: string; revenueType: string; costType: string }>(null);

  const lookups = trpc.settings.lookups.useQuery();
  const services = trpc.settings.services.useQuery();
  const users = trpc.settings.users.useQuery();
  const audit = trpc.settings.auditLogs.useQuery({ limit: 120 });
  const reminderDays = trpc.settings.reminderDays.useQuery();
  const [reminderInput, setReminderInput] = useState<number | null>(null);

  const setReminderDays = trpc.settings.setReminderDays.useMutation({
    onSuccess: r => {
      setReminderInput(null);
      utils.settings.reminderDays.invalidate();
      utils.alerts.invalidate();
      toast.success(`Reminders now fire ${r.reminderDays} day(s) before a claim is due`);
    },
    onError: e => toast.error(e.message),
  });

  const departments = (lookups.data ?? []).filter(l => l.category === "department" && l.active === 1);
  const activeCategory = CATEGORIES.find(c => c.key === category)!;
  const values = (lookups.data ?? []).filter(l => l.category === category);

  const createLookup = trpc.settings.createLookup.useMutation({
    onSuccess: () => {
      setNewValue("");
      setNewNumeric(0);
      utils.settings.lookups.invalidate();
      toast.success("Added to master data");
    },
    onError: e => toast.error(e.message),
  });

  const deleteLookup = trpc.settings.deleteLookup.useMutation({
    onSuccess: () => {
      utils.settings.lookups.invalidate();
      toast.success("Removed");
    },
  });

  const createService = trpc.settings.createService.useMutation({
    onSuccess: () => {
      setServiceForm(null);
      utils.settings.services.invalidate();
      toast.success("Service added");
    },
    onError: e => toast.error(e.message),
  });

  const updateRole = trpc.settings.updateUserRole.useMutation({
    onSuccess: () => {
      utils.settings.users.invalidate();
      toast.success("Role updated");
    },
  });

  const revokeAccess = trpc.settings.revokeAccess.useMutation({
    onSuccess: () => {
      utils.settings.users.invalidate();
      utils.hr.employees.invalidate();
      toast.success("Access revoked");
    },
    onError: e => toast.error(e.message),
  });

  const setPassword = trpc.settings.setPassword.useMutation({
    onSuccess: () => {
      utils.settings.users.invalidate();
      toast.success("Password updated");
    },
    onError: e => toast.error(e.message),
  });

  const clearPassword = trpc.settings.clearPassword.useMutation({
    onSuccess: () => {
      utils.settings.users.invalidate();
      toast.success("Password removed — this account no longer needs one to log in");
    },
    onError: e => toast.error(e.message),
  });

  const clearData = trpc.settings.clearData.useMutation({
    onSuccess: () => {
      utils.invalidate();
      toast.success("Transactional data cleared");
    },
  });

  return (
    <div className="module-page">
      <div className="module-head">
        <div>
          <div className="eyebrow">Workspace / Settings</div>
          <h1>Settings &amp; master data</h1>
          <p>These lists drive every dropdown and validation rule across the system.</p>
        </div>
      </div>

      <div className="tab-bar">
        {TABS.map(t => (
          <button key={t} className={`tab ${tab === t ? "tab-active" : ""}`} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      {tab === "Master data" && (
        <div className="report-grid">
          <div className="panel report-panel">
            <div className="panel-head">
              <div>
                <div className="panel-kicker">Lists</div>
                <h2>Categories</h2>
              </div>
            </div>
            <div className="list-picker">
              {CATEGORIES.map(c => (
                <button key={c.key} className={category === c.key ? "picker-active" : ""} onClick={() => setCategory(c.key)}>
                  {c.label}
                  <span>{(lookups.data ?? []).filter(l => l.category === c.key).length}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="panel report-panel">
            <div className="panel-head">
              <div>
                <div className="panel-kicker">{activeCategory.label}</div>
                <h2>Values</h2>
              </div>
            </div>
            <div className="inline-form">
              <input placeholder={`Add to ${activeCategory.label.toLowerCase()}`} value={newValue} onChange={e => setNewValue(e.target.value)} />
              {activeCategory.numeric && (
                <input
                  type="number"
                  className="narrow"
                  placeholder="%"
                  value={newNumeric}
                  onChange={e => setNewNumeric(Number(e.target.value))}
                />
              )}
              <button
                className="primary-button"
                onClick={() => {
                  if (newValue.trim().length < 1) return toast.error("Type a value first");
                  createLookup.mutate({ category, name: newValue.trim(), numericValue: activeCategory.numeric ? newNumeric : 0 });
                }}
              >
                <Plus size={15} /> Add
              </button>
            </div>
            {values.length === 0 ? (
              <Empty message="This list is empty." />
            ) : (
              <div className="mini-table">
                {values.map(v => (
                  <div key={v.id}>
                    <span>{v.name}</span>
                    <span>{activeCategory.numeric ? `${v.numericValue}%` : v.nameAr ?? ""}</span>
                    <span className="row-actions">
                      <button className="mini-button danger" onClick={() => deleteLookup.mutate({ id: v.id })}>
                        <Trash2 size={13} />
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "Services" && (
        <div className="panel report-panel">
          <div className="panel-head">
            <div>
              <div className="panel-kicker">Master data</div>
              <h2>Services catalogue</h2>
            </div>
            <button
              className="primary-button"
              onClick={() =>
                setServiceForm({ name: "", nameAr: "", department: departments[0]?.name ?? "", revenueType: "Project fee", costType: "Direct" })
              }
            >
              <Plus size={16} /> New service
            </button>
          </div>
          <div className="module-table">
            <div className="module-row module-header cols-5">
              <span>Code</span>
              <span>Service</span>
              <span>Department</span>
              <span>Revenue type</span>
              <span>Cost type</span>
            </div>
            {(services.data ?? []).map(s => (
              <div className="module-row cols-5" key={s.id}>
                <span className="claim-code">{s.serviceCode}</span>
                <span>
                  <b>{s.name}</b>
                  <small>{s.nameAr ?? ""}</small>
                </span>
                <span>{s.department}</span>
                <span>{s.revenueType ?? "—"}</span>
                <span>{s.costType ?? "—"}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "Users & roles" && (
        <div className="panel report-panel">
          <div className="panel-head">
            <div>
              <div className="panel-kicker">Access control</div>
              <h2>Users &amp; roles</h2>
            </div>
          </div>
          <div className="module-table">
            <div className="module-row module-header cols-5">
              <span>User</span>
              <span>Linked employee</span>
              <span>Last sign-in</span>
              <span>Role</span>
              <span>Access</span>
            </div>
            {(users.data ?? []).map((u: any) => (
              <div className="module-row cols-5" key={u.id}>
                <span>
                  <b>{u.name ?? "—"}</b>
                  <small>{u.email ?? u.loginMethod ?? ""}</small>
                </span>
                <span>
                  {u.employeeCode ? (
                    <>
                      <b className="claim-code">{u.employeeCode}</b>
                      <small>{u.position ?? ""}</small>
                    </>
                  ) : (
                    "—"
                  )}
                </span>
                <span>{dateLabel(u.lastSignedIn as unknown as string)}</span>
                <span>
                  <select className="select-inline" value={u.role} onChange={e => updateRole.mutate({ id: u.id, role: e.target.value as any })}>
                    {ROLES.map(r => (
                      <option key={r} value={r}>
                        {r.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                </span>
                <span className="row-actions">
                  {u.employeeId ? (
                    <button
                      className="mini-button danger"
                      onClick={() => {
                        if (window.confirm(`Revoke access for ${u.name}?`)) revokeAccess.mutate({ userId: u.id });
                      }}
                    >
                      Revoke
                    </button>
                  ) : (
                    <small className="muted-line" style={{ margin: 0 }}>
                      {u.loginMethod === "local" ? "Local session" : "Signed in"}
                    </small>
                  )}
                  <button
                    className="mini-button"
                    title="Reset password"
                    onClick={() => {
                      const next = window.prompt(`New password for ${u.name} (min. 4 characters):`);
                      if (next && next.trim().length >= 4) setPassword.mutate({ userId: u.id, password: next.trim() });
                      else if (next !== null) toast.error("Password must be at least 4 characters");
                    }}
                  >
                    {u.hasPassword ? "Reset password" : "Set password"}
                  </button>
                  {u.hasPassword && (
                    <button
                      className="mini-button danger"
                      title="Remove password — account becomes passwordless"
                      onClick={() => {
                        if (window.confirm(`Remove ${u.name}'s password? They'll be able to log in with no password, like the default admin.`)) {
                          clearPassword.mutate({ userId: u.id });
                        }
                      }}
                    >
                      Remove password
                    </button>
                  )}
                </span>
              </div>
            ))}
          </div>
          <p className="muted-line" style={{ marginTop: 14 }}>
            To grant a new person access, go to <b>Employees</b> and use the "Grant access" button on their row.
          </p>
        </div>
      )}

      {tab === "Audit log" && (
        <div className="panel report-panel">
          <div className="panel-head">
            <div>
              <div className="panel-kicker">Traceability</div>
              <h2>Audit log</h2>
            </div>
          </div>
          {(audit.data ?? []).length === 0 ? (
            <Empty message="No activity recorded yet." />
          ) : (
            <div className="module-table">
              <div className="module-row module-header cols-5">
                <span>When</span>
                <span>User</span>
                <span>Entity</span>
                <span>Action</span>
                <span>Details</span>
              </div>
              {(audit.data ?? []).map(a => (
                <div className="module-row cols-5" key={a.id}>
                  <span>{new Date(a.createdAt as unknown as string).toLocaleString("en-GB")}</span>
                  <span>{a.userName ?? "system"}</span>
                  <span className="claim-code">{a.entityCode ?? a.entityType}</span>
                  <span>{a.action}</span>
                  <span>{a.details ?? "—"}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "Notifications" && (
        <div className="panel report-panel">
          <div className="panel-head">
            <div>
              <div className="panel-kicker">Reminders</div>
              <h2>Payment due-date alerts</h2>
            </div>
          </div>
          <p className="muted-line">
            The system automatically raises a notification for any claim that becomes overdue, and warns you ahead of time
            as a client's due date approaches. Choose how many days in advance that early warning should fire.
          </p>
          <div className="inline-form">
            <input
              type="number"
              min={1}
              max={60}
              className="narrow"
              value={reminderInput ?? reminderDays.data ?? 7}
              onChange={e => setReminderInput(Number(e.target.value))}
            />
            <span className="muted-line" style={{ margin: 0 }}>
              days before the due date
            </span>
            <button
              className="primary-button"
              disabled={setReminderDays.isPending}
              onClick={() => setReminderDays.mutate({ days: reminderInput ?? reminderDays.data ?? 7 })}
            >
              Save
            </button>
          </div>
        </div>
      )}

      {tab === "Data" && (
        <div className="panel report-panel">
          <div className="panel-head">
            <div>
              <div className="panel-kicker">Maintenance</div>
              <h2>Database</h2>
            </div>
          </div>
          <p className="muted-line">
            All records live in a local SQLite file on this machine. Everything you save stays after a refresh or restart.
            Back it up by copying the <code>data/</code> folder.
          </p>
          <button
            className="ghost-button danger"
            onClick={() => {
              if (window.confirm("Delete all clients, projects, claims, collections and expenses? Master data and the audit log are kept.")) {
                clearData.mutate();
              }
            }}
          >
            <Trash2 size={15} /> Clear transactional data
          </button>
        </div>
      )}

      {serviceForm && (
        <Modal kicker="Master data" title="New service" onClose={() => setServiceForm(null)}>
          <FormGrid>
            <Field label="Service name *">
              <input value={serviceForm.name} onChange={e => setServiceForm({ ...serviceForm, name: e.target.value })} />
            </Field>
            <Field label="Arabic name">
              <input value={serviceForm.nameAr} onChange={e => setServiceForm({ ...serviceForm, nameAr: e.target.value })} />
            </Field>
            <Field label="Department *">
              <select value={serviceForm.department} onChange={e => setServiceForm({ ...serviceForm, department: e.target.value })}>
                {departments.map(d => (
                  <option key={d.id}>{d.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Revenue type">
              <input value={serviceForm.revenueType} onChange={e => setServiceForm({ ...serviceForm, revenueType: e.target.value })} />
            </Field>
            <Field label="Cost type">
              <input value={serviceForm.costType} onChange={e => setServiceForm({ ...serviceForm, costType: e.target.value })} />
            </Field>
          </FormGrid>
          <button
            className="primary-button full"
            onClick={() => {
              if (serviceForm.name.trim().length < 2) return toast.error("Service name is required");
              if (!serviceForm.department) return toast.error("Pick a department");
              createService.mutate(serviceForm);
            }}
          >
            Create service
          </button>
        </Modal>
      )}
    </div>
  );
}
