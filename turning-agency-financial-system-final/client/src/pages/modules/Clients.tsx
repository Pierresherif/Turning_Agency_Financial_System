import { useState } from "react";
import { Archive, Download, FileClock, Pencil, Plus, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { dateLabel, exportCsv, money, periodRange, type PeriodKey } from "@/lib/format";
import { Empty, Field, FormGrid, Modal, PeriodPicker, Stat } from "@/components/finance/Ui";

type ClientRow = {
  id: number;
  clientCode: string;
  companyName: string;
  companyNameAr: string | null;
  clientType: string | null;
  industry: string | null;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  country: string | null;
  taxNumber: string | null;
  accountManager: string | null;
  salesRepresentative: string | null;
  leadSource: string | null;
  paymentTermsDays: number;
  creditLimit: number;
  preferredPaymentMethod: string | null;
  notes: string | null;
  active: number;
  projectCount: number;
  revenue: number;
  collected: number;
  outstanding: number;
};

const empty = {
  companyName: "",
  companyNameAr: "",
  clientType: "",
  industry: "",
  contactPerson: "",
  jobTitle: "",
  email: "",
  phone: "",
  city: "",
  country: "Egypt",
  taxNumber: "",
  accountManager: "",
  salesRepresentative: "",
  leadSource: "",
  paymentTermsDays: 30,
  creditLimit: 0,
  preferredPaymentMethod: "",
  notes: "",
};

export default function Clients() {
  const utils = trpc.useUtils();
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState<typeof empty | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [statementId, setStatementId] = useState<number | null>(null);
  const [statementPeriod, setStatementPeriod] = useState<PeriodKey>("quarter");

  const clientsQuery = trpc.finance.clients.useQuery({ search: search || undefined });
  const lookups = trpc.settings.lookups.useQuery();
  const detail = trpc.finance.client.useQuery({ id: detailId ?? 0 }, { enabled: detailId !== null });
  const range = periodRange(statementPeriod);
  const statement = trpc.finance.clientStatement.useQuery(
    { id: statementId ?? 0, from: range.from, to: range.to },
    { enabled: statementId !== null }
  );

  const options = (category: string) => (lookups.data ?? []).filter(l => l.category === category && l.active === 1);

  const refresh = () => {
    utils.finance.clients.invalidate();
    utils.finance.summary.invalidate();
    utils.reports.invalidate();
  };

  const createClient = trpc.finance.createClient.useMutation({
    onSuccess: r => {
      toast.success(`Client ${r.clientCode} saved`);
      setForm(null);
      refresh();
    },
    onError: e => toast.error(e.message),
  });

  const updateClient = trpc.finance.updateClient.useMutation({
    onSuccess: () => {
      toast.success("Client updated");
      setForm(null);
      setEditingId(null);
      refresh();
    },
    onError: e => toast.error(e.message),
  });

  const setActive = trpc.finance.setClientActive.useMutation({
    onSuccess: () => {
      toast.success("Client status updated");
      refresh();
    },
    onError: e => toast.error(e.message),
  });

  const rows = ((clientsQuery.data ?? []) as ClientRow[]).filter(c => (showArchived ? true : c.active === 1));
  const totals = rows.reduce(
    (acc, c) => ({ revenue: acc.revenue + c.revenue, outstanding: acc.outstanding + c.outstanding }),
    { revenue: 0, outstanding: 0 }
  );

  const openNew = () => {
    setEditingId(null);
    setForm({ ...empty });
  };

  const openEdit = (c: ClientRow) => {
    setEditingId(c.id);
    setForm({
      companyName: c.companyName,
      companyNameAr: c.companyNameAr ?? "",
      clientType: c.clientType ?? "",
      industry: c.industry ?? "",
      contactPerson: c.contactPerson ?? "",
      jobTitle: "",
      email: c.email ?? "",
      phone: c.phone ?? "",
      city: c.city ?? "",
      country: c.country ?? "",
      taxNumber: c.taxNumber ?? "",
      accountManager: c.accountManager ?? "",
      salesRepresentative: c.salesRepresentative ?? "",
      leadSource: c.leadSource ?? "",
      paymentTermsDays: c.paymentTermsDays,
      creditLimit: c.creditLimit,
      preferredPaymentMethod: c.preferredPaymentMethod ?? "",
      notes: c.notes ?? "",
    });
  };

  const submit = () => {
    if (!form) return;
    if (form.companyName.trim().length < 2) return toast.error("Company name is required");
    const payload = {
      ...form,
      email: form.email || undefined,
      paymentTermsDays: Number(form.paymentTermsDays) || 30,
      creditLimit: Number(form.creditLimit) || 0,
    };
    if (editingId) updateClient.mutate({ id: editingId, ...payload });
    else createClient.mutate(payload);
  };

  return (
    <div className="module-page">
      <div className="module-head">
        <div>
          <div className="eyebrow">Workspace / Clients</div>
          <h1>Client directory</h1>
          <p>Every client gets a permanent code. Projects, claims and collections hang off this record.</p>
        </div>
        <div className="head-actions">
          <button className="ghost-button" onClick={() => exportCsv("clients", rows)}>
            <Download size={15} /> Export
          </button>
          <button className="primary-button" onClick={openNew}>
            <Plus size={17} /> New client
          </button>
        </div>
      </div>

      <div className="module-summary">
        <Stat label="Clients in view" value={rows.length} />
        <Stat label="Booked revenue" value={money(totals.revenue, true)} />
        <Stat label="Outstanding" value={money(totals.outstanding, true)} tone={totals.outstanding > 0 ? "amber" : "teal"} />
      </div>

      <div className="panel module-panel">
        <div className="module-toolbar">
          <div className="search-box">
            <Search size={15} />
            <input placeholder="Search name, code, industry" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <label className="check-inline">
            <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} />
            Show archived
          </label>
        </div>

        {clientsQuery.isLoading ? (
          <Empty message="Loading clients…" />
        ) : rows.length === 0 ? (
          <Empty message="No clients yet. Create your first client to start the chain." action={<button className="primary-button" onClick={openNew}><Plus size={16} /> New client</button>} />
        ) : (
          <div className="module-table">
            <div className="module-row module-header cols-7">
              <span>Code</span>
              <span>Company</span>
              <span>Industry</span>
              <span>Projects</span>
              <span>Revenue</span>
              <span>Outstanding</span>
              <span>Actions</span>
            </div>
            {rows.map(c => (
              <div className="module-row cols-7" key={c.id}>
                <span className="claim-code">{c.clientCode}</span>
                <span>
                  <b>{c.companyName}</b>
                  <small>{c.contactPerson ?? c.email ?? "—"}</small>
                </span>
                <span>{c.industry ?? "—"}</span>
                <span>{c.projectCount}</span>
                <span className="amount">{money(c.revenue, true)}</span>
                <span className={c.outstanding > 0 ? "amount overdue" : "amount"}>{money(c.outstanding, true)}</span>
                <span className="row-actions">
                  <button className="mini-button" onClick={() => setDetailId(c.id)}>View</button>
                  <button className="mini-button" title="Statement" onClick={() => setStatementId(c.id)}>
                    <FileClock size={13} />
                  </button>
                  <button className="mini-button" onClick={() => openEdit(c)} title="Edit">
                    <Pencil size={13} />
                  </button>
                  <button
                    className="mini-button"
                    title={c.active === 1 ? "Archive" : "Restore"}
                    onClick={() => setActive.mutate({ id: c.id, active: c.active !== 1 })}
                  >
                    {c.active === 1 ? <Archive size={13} /> : <RotateCcw size={13} />}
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
          kicker={editingId ? "Edit record" : "Master data"}
          title={editingId ? "Edit client" : "New client"}
          onClose={() => {
            setForm(null);
            setEditingId(null);
          }}
        >
          <FormGrid>
            <Field label="Company name (EN) *">
              <input value={form.companyName} onChange={e => setForm({ ...form, companyName: e.target.value })} />
            </Field>
            <Field label="Company name (AR)">
              <input value={form.companyNameAr} onChange={e => setForm({ ...form, companyNameAr: e.target.value })} />
            </Field>
            <Field label="Client type">
              <select value={form.clientType} onChange={e => setForm({ ...form, clientType: e.target.value })}>
                <option value="">—</option>
                {options("clientType").map(o => (
                  <option key={o.id}>{o.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Industry">
              <select value={form.industry} onChange={e => setForm({ ...form, industry: e.target.value })}>
                <option value="">—</option>
                {options("industry").map(o => (
                  <option key={o.id}>{o.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Contact person">
              <input value={form.contactPerson} onChange={e => setForm({ ...form, contactPerson: e.target.value })} />
            </Field>
            <Field label="Job title">
              <input value={form.jobTitle} onChange={e => setForm({ ...form, jobTitle: e.target.value })} />
            </Field>
            <Field label="Email">
              <input value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
            </Field>
            <Field label="Phone">
              <input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label="City">
              <input value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} />
            </Field>
            <Field label="Country">
              <input value={form.country} onChange={e => setForm({ ...form, country: e.target.value })} />
            </Field>
            <Field label="Tax number">
              <input value={form.taxNumber} onChange={e => setForm({ ...form, taxNumber: e.target.value })} />
            </Field>
            <Field label="Lead source">
              <select value={form.leadSource} onChange={e => setForm({ ...form, leadSource: e.target.value })}>
                <option value="">—</option>
                {options("leadSource").map(o => (
                  <option key={o.id}>{o.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Account manager">
              <select value={form.accountManager} onChange={e => setForm({ ...form, accountManager: e.target.value })}>
                <option value="">—</option>
                {options("accountManager").map(o => (
                  <option key={o.id}>{o.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Sales representative">
              <select
                value={form.salesRepresentative}
                onChange={e => setForm({ ...form, salesRepresentative: e.target.value })}
              >
                <option value="">—</option>
                {options("salesRepresentative").map(o => (
                  <option key={o.id}>{o.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Payment terms (days)">
              <input
                type="number"
                value={form.paymentTermsDays}
                onChange={e => setForm({ ...form, paymentTermsDays: Number(e.target.value) })}
              />
            </Field>
            <Field label="Credit limit">
              <input
                type="number"
                value={form.creditLimit}
                onChange={e => setForm({ ...form, creditLimit: Number(e.target.value) })}
              />
            </Field>
            <Field label="Preferred payment method">
              <select
                value={form.preferredPaymentMethod}
                onChange={e => setForm({ ...form, preferredPaymentMethod: e.target.value })}
              >
                <option value="">—</option>
                {options("paymentMethod").map(o => (
                  <option key={o.id}>{o.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Notes" span>
              <textarea rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
            </Field>
          </FormGrid>
          <button
            className="primary-button full"
            onClick={submit}
            disabled={createClient.isPending || updateClient.isPending}
          >
            {editingId ? "Save changes" : "Create client"}
          </button>
        </Modal>
      )}

      {detailId !== null && (
        <Modal wide kicker="Client profile" title={detail.data?.client.companyName ?? "Loading…"} onClose={() => setDetailId(null)}>
          {detail.isLoading || !detail.data ? (
            <Empty message="Loading profile…" />
          ) : (
            <div className="detail-body">
              <div className="detail-grid">
                <div>
                  <span>Code</span>
                  <b>{detail.data.client.clientCode}</b>
                </div>
                <div>
                  <span>Payment terms</span>
                  <b>Net {detail.data.client.paymentTermsDays}</b>
                </div>
                <div>
                  <span>Credit limit</span>
                  <b>{money(detail.data.client.creditLimit, true)}</b>
                </div>
                <div>
                  <span>Account manager</span>
                  <b>{detail.data.client.accountManager ?? "—"}</b>
                </div>
              </div>

              <h3 className="detail-title">Projects</h3>
              {(detail.data.projects as any[]).length === 0 ? (
                <p className="muted-line">No projects yet.</p>
              ) : (
                <div className="mini-table">
                  {(detail.data.projects as any[]).map(p => (
                    <div key={p.id}>
                      <span className="claim-code">{p.projectCode}</span>
                      <span>{p.name}</span>
                      <span className="amount">{money(p.claimed, true)}</span>
                      <span className="amount">{money(p.collected, true)}</span>
                    </div>
                  ))}
                </div>
              )}

              <h3 className="detail-title">Claims</h3>
              {(detail.data.claims as any[]).length === 0 ? (
                <p className="muted-line">No claims yet.</p>
              ) : (
                <div className="mini-table">
                  {(detail.data.claims as any[]).map(c => (
                    <div key={c.id}>
                      <span className="claim-code">{c.claimCode}</span>
                      <span>{dateLabel(c.dueDate)}</span>
                      <span className="amount">{money(c.totalAmount, true)}</span>
                      <span className="amount">{money(c.totalAmount - c.collected, true)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Modal>
      )}

      {statementId !== null && (
        <Modal
          wide
          kicker="Client statement"
          title={statement.data?.client.companyName ?? "Loading…"}
          onClose={() => setStatementId(null)}
        >
          <div className="statement-toolbar">
            <PeriodPicker value={statementPeriod} onChange={setStatementPeriod} />
            <button
              className="ghost-button"
              onClick={() =>
                exportCsv(
                  `statement-${statement.data?.client.clientCode ?? statementId}`,
                  (statement.data?.entries ?? []).map(e => ({
                    date: e.date,
                    type: e.kind,
                    code: e.code,
                    description: e.label,
                    project: e.projectName,
                    amount: e.amount,
                    balance: e.balance,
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
                <Stat label="Opening balance" value={money(statement.data.openingBalance, true)} />
                <Stat label="Invoiced this period" value={money(statement.data.periodInvoiced, true)} />
                <Stat label="Collected this period" value={money(statement.data.periodCollected, true)} tone="teal" />
                <Stat
                  label="Closing balance"
                  value={money(statement.data.closingBalance, true)}
                  tone={statement.data.closingBalance > 0 ? "amber" : "teal"}
                />
              </div>

              {statement.data.nextDue && (
                <p className="statement-next-due">
                  Next payment due: <b>{dateLabel(statement.data.nextDue.dueDate)}</b> — {statement.data.nextDue.claimCode} ·{" "}
                  {money(statement.data.nextDue.balance)}
                </p>
              )}

              <h3 className="detail-title">Ledger — every invoice and payment, in order</h3>
              {statement.data.entries.length === 0 ? (
                <Empty message="Nothing in this period." />
              ) : (
                <div className="statement-table">
                  <div className="statement-row statement-header">
                    <span>Date</span>
                    <span>Type</span>
                    <span>Reference</span>
                    <span>Description</span>
                    <span>Amount</span>
                    <span>Balance</span>
                  </div>
                  {statement.data.entries.map((e, i) => (
                    <div className="statement-row" key={`${e.code}-${i}`}>
                      <span>{dateLabel(e.date)}</span>
                      <span className={e.kind === "claim" ? "tag-invoice" : "tag-payment"}>
                        {e.kind === "claim" ? "Invoice" : "Payment"}
                      </span>
                      <span className="claim-code">{e.code}</span>
                      <span>
                        {e.label}
                        <small>{e.projectName}</small>
                      </span>
                      <span className={e.kind === "claim" ? "amount" : "amount teal-text"}>
                        {e.kind === "claim" ? "+" : "-"}
                        {money(e.amount, true)}
                      </span>
                      <span className={e.balance > 0 ? "amount overdue" : "amount"}>{money(e.balance, true)}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
