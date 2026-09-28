import { useState } from "react";
import { Download, Pencil, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { STATUS_LABEL, dateLabel, exportCsv, money, pct, today } from "@/lib/format";
import { Bar, Empty, Field, FormGrid, Modal, Pill, Stat } from "@/components/finance/Ui";

const STATUSES = ["new", "in_progress", "on_hold", "completed", "cancelled"] as const;

const empty = {
  clientId: 0,
  serviceId: 0,
  name: "",
  description: "",
  status: "new" as (typeof STATUSES)[number],
  projectValue: 0,
  progress: 0,
  startDate: today(),
  endDate: "",
  accountManager: "",
};

export default function Projects({ onOpenClaims }: { onOpenClaims: (projectId: number) => void }) {
  const utils = trpc.useUtils();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [form, setForm] = useState<typeof empty | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);

  const projectsQuery = trpc.finance.projects.useQuery({ search: search || undefined, status: status || undefined });
  const clients = trpc.finance.clients.useQuery({});
  const services = trpc.settings.services.useQuery();

  const refresh = () => {
    utils.finance.projects.invalidate();
    utils.finance.summary.invalidate();
    utils.reports.invalidate();
  };

  const create = trpc.finance.createProject.useMutation({
    onSuccess: r => {
      toast.success(`Project ${r.projectCode} created`);
      setForm(null);
      refresh();
    },
    onError: e => toast.error(e.message),
  });

  const update = trpc.finance.updateProject.useMutation({
    onSuccess: () => {
      toast.success("Project updated");
      setForm(null);
      setEditingId(null);
      refresh();
    },
    onError: e => toast.error(e.message),
  });

  const rows = (projectsQuery.data ?? []) as any[];
  const portfolio = rows.reduce((s, p) => s + Number(p.projectValue || 0), 0);
  const claimed = rows.reduce((s, p) => s + p.claimed, 0);

  const openNew = () => {
    setEditingId(null);
    setForm({ ...empty, clientId: clients.data?.[0]?.id ?? 0, serviceId: services.data?.[0]?.id ?? 0 });
  };

  const openEdit = (p: any) => {
    setEditingId(p.id);
    setForm({
      clientId: p.clientId,
      serviceId: p.serviceId ?? 0,
      name: p.name,
      description: p.description ?? "",
      status: p.status,
      projectValue: p.projectValue,
      progress: p.progress,
      startDate: p.startDate ?? today(),
      endDate: p.endDate ?? "",
      accountManager: p.accountManager ?? "",
    });
  };

  const submit = () => {
    if (!form) return;
    if (!form.clientId) return toast.error("Pick a client first — a project must belong to a client");
    if (form.name.trim().length < 2) return toast.error("Project name is required");
    const payload = {
      clientId: Number(form.clientId),
      serviceId: form.serviceId ? Number(form.serviceId) : undefined,
      name: form.name,
      description: form.description || undefined,
      status: form.status,
      projectValue: Number(form.projectValue) || 0,
      progress: Number(form.progress) || 0,
      startDate: form.startDate || undefined,
      endDate: form.endDate || undefined,
      accountManager: form.accountManager || undefined,
    };
    if (editingId) update.mutate({ id: editingId, ...payload });
    else create.mutate(payload);
  };

  return (
    <div className="module-page">
      <div className="module-head">
        <div>
          <div className="eyebrow">Workspace / Projects</div>
          <h1>Project portfolio</h1>
          <p>Value, delivery status and profitability — calculated from claims and expenses.</p>
        </div>
        <div className="head-actions">
          <button className="ghost-button" onClick={() => exportCsv("projects", rows)}>
            <Download size={15} /> Export
          </button>
          <button className="primary-button" onClick={openNew}>
            <Plus size={17} /> New project
          </button>
        </div>
      </div>

      <div className="module-summary">
        <Stat label="Projects in view" value={rows.length} />
        <Stat label="Portfolio value" value={money(portfolio, true)} />
        <Stat label="Claimed to date" value={money(claimed, true)} tone="teal" />
      </div>

      <div className="panel module-panel">
        <div className="module-toolbar">
          <div className="search-box">
            <Search size={15} />
            <input placeholder="Search project, client, service" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="select-inline" value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {STATUSES.map(s => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>

        {projectsQuery.isLoading ? (
          <Empty message="Loading projects…" />
        ) : rows.length === 0 ? (
          <Empty message="No projects match this view." />
        ) : (
          <div className="module-table">
            <div className="module-row module-header cols-7">
              <span>Code</span>
              <span>Project / client</span>
              <span>Service</span>
              <span>Value</span>
              <span>Claimed / collected</span>
              <span>Margin</span>
              <span>Status</span>
            </div>
            {rows.map(p => (
              <div className="module-row cols-7" key={p.id}>
                <span className="claim-code">{p.projectCode}</span>
                <span>
                  <b>{p.name}</b>
                  <small>{p.clientName}</small>
                  <Bar value={p.progress} max={100} />
                </span>
                <span>{p.serviceName ?? "—"}</span>
                <span className="amount">
                  {money(p.projectValue, true)}
                  {p.remaining !== null && (
                    <small className={p.remaining < 0 ? "sub-amount overdue" : "sub-amount"}>
                      {p.remaining < 0 ? `${money(Math.abs(p.remaining), true)} over` : `${money(p.remaining, true)} left`}
                    </small>
                  )}
                </span>
                <span className="amount">
                  {money(p.claimed, true)}
                  <small className="sub-amount">{money(p.collected, true)} collected</small>
                </span>
                <span className={p.margin < 0 ? "amount overdue" : "amount"}>{pct(p.margin)}</span>
                <span className="row-actions">
                  <Pill status={p.status} />
                  <button className="mini-button" onClick={() => onOpenClaims(p.id)}>
                    Claims
                  </button>
                  <button className="mini-button" onClick={() => openEdit(p)}>
                    <Pencil size={13} />
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {form && (
        <Modal
          wide
          kicker={editingId ? "Edit record" : "Delivery"}
          title={editingId ? "Edit project" : "New project"}
          onClose={() => {
            setForm(null);
            setEditingId(null);
          }}
        >
          <FormGrid>
            <Field label="Client *" hint="Company details are inherited from this record">
              <select value={form.clientId} onChange={e => setForm({ ...form, clientId: Number(e.target.value) })}>
                <option value={0}>Select a client…</option>
                {(clients.data ?? []).map(c => (
                  <option key={c.id} value={c.id}>
                    {c.clientCode} — {c.companyName}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Service" hint="Department is inherited from the service">
              <select value={form.serviceId} onChange={e => setForm({ ...form, serviceId: Number(e.target.value) })}>
                <option value={0}>—</option>
                {(services.data ?? []).map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.department})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Project name *" span>
              <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Project value">
              <input
                type="number"
                value={form.projectValue}
                onChange={e => setForm({ ...form, projectValue: Number(e.target.value) })}
              />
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
            <Field label="Start date">
              <input type="date" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} />
            </Field>
            <Field label="End date">
              <input type="date" value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} />
            </Field>
            <Field label="Progress %">
              <input
                type="number"
                min={0}
                max={100}
                value={form.progress}
                onChange={e => setForm({ ...form, progress: Number(e.target.value) })}
              />
            </Field>
            <Field label="Account manager">
              <input
                value={form.accountManager}
                onChange={e => setForm({ ...form, accountManager: e.target.value })}
                placeholder="Inherited from client if empty"
              />
            </Field>
            <Field label="Description" span>
              <textarea rows={2} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
            </Field>
          </FormGrid>
          <button className="primary-button full" onClick={submit} disabled={create.isPending || update.isPending}>
            {editingId ? "Save changes" : "Create project"}
          </button>
          {form.startDate && <p className="muted-line">Started {dateLabel(form.startDate)}</p>}
        </Modal>
      )}
    </div>
  );
}
