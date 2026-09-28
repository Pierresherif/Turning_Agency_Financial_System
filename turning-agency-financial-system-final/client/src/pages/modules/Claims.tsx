import { useEffect, useMemo, useState } from "react";
import { Ban, Check, Download, Plus, Search, Send, Wallet } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { STATUS_LABEL, addDays, dateLabel, exportCsv, money, today } from "@/lib/format";
import { Empty, Field, FormGrid, Modal, Pill, Stat } from "@/components/finance/Ui";

const STATUSES = ["draft", "submitted", "approved", "partially_paid", "paid", "overdue", "cancelled"] as const;

export default function Claims({
  projectFilter,
  clearProjectFilter,
}: {
  projectFilter: number | null;
  clearProjectFilter: () => void;
}) {
  const utils = trpc.useUtils();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [payFor, setPayFor] = useState<any | null>(null);

  const claimsQuery = trpc.finance.claims.useQuery({
    search: search || undefined,
    status: status || undefined,
    projectId: projectFilter ?? undefined,
  });
  const projects = trpc.finance.projects.useQuery({});
  const lookups = trpc.settings.lookups.useQuery();

  const vatRates = (lookups.data ?? []).filter(l => l.category === "vatRate" && l.active === 1);
  const paymentMethods = (lookups.data ?? []).filter(l => l.category === "paymentMethod" && l.active === 1);

  const [form, setForm] = useState({
    projectId: 0,
    claimDate: today(),
    dueDate: addDays(30),
    description: "",
    amount: 0,
    vatRate: 14,
    status: "draft" as (typeof STATUSES)[number],
    notes: "",
  });

  const [payment, setPayment] = useState({
    amount: 0,
    collectionDate: today(),
    paymentMethod: "Bank transfer",
    referenceNumber: "",
    notes: "",
  });

  useEffect(() => {
    if (payFor) setPayment(p => ({ ...p, amount: Number(payFor.outstanding.toFixed(2)), collectionDate: today() }));
  }, [payFor]);

  const refresh = () => {
    utils.finance.claims.invalidate();
    utils.finance.collections.invalidate();
    utils.finance.summary.invalidate();
    utils.finance.projects.invalidate();
    utils.finance.clients.invalidate();
    utils.reports.invalidate();
    utils.alerts.invalidate();
  };

  const createClaim = trpc.finance.createClaim.useMutation({
    onSuccess: r => {
      toast.success(`Claim ${r.claimCode} created`);
      setShowForm(false);
      setForm(f => ({ ...f, description: "", amount: 0 }));
      refresh();
    },
    onError: (e, variables) => {
      if (e.message.startsWith("OVER_BUDGET:")) {
        const message = e.message.replace("OVER_BUDGET: ", "");
        if (window.confirm(`${message}\n\nCreate this claim anyway?`)) {
          createClaim.mutate({ ...variables, confirmOverBudget: true });
        }
        return;
      }
      toast.error(e.message);
    },
  });

  const setStatusMutation = trpc.finance.setClaimStatus.useMutation({
    onSuccess: r => {
      toast.success(`${r.claimCode} → ${STATUS_LABEL[r.status] ?? r.status}`);
      refresh();
    },
    onError: e => toast.error(e.message),
  });

  const voidClaim = trpc.finance.voidClaim.useMutation({
    onSuccess: () => {
      toast.success("Claim voided (kept in the audit trail)");
      refresh();
    },
    onError: e => toast.error(e.message),
  });

  const createCollection = trpc.finance.createCollection.useMutation({
    onSuccess: r => {
      toast.success(`Collection ${r.collectionCode} recorded`);
      setPayFor(null);
      refresh();
    },
    onError: e => toast.error(e.message),
  });

  const rows = (claimsQuery.data ?? []) as any[];
  const totals = useMemo(
    () =>
      rows.reduce(
        (a, r) => ({
          total: a.total + r.totalAmount,
          collected: a.collected + r.collected,
          outstanding: a.outstanding + r.outstanding,
        }),
        { total: 0, collected: 0, outstanding: 0 }
      ),
    [rows]
  );

  const vatAmount = (Number(form.amount) * Number(form.vatRate)) / 100;
  const selectedProject = (projects.data ?? []).find((p: any) => p.id === Number(form.projectId)) as any;

  const submitClaim = () => {
    if (!form.projectId) return toast.error("Pick a project — a claim must belong to a project");
    if (form.description.trim().length < 2) return toast.error("Add a description / milestone");
    if (Number(form.amount) <= 0) return toast.error("Amount must be greater than zero");
    createClaim.mutate({
      projectId: Number(form.projectId),
      claimDate: form.claimDate,
      dueDate: form.dueDate,
      description: form.description,
      amount: Number(form.amount),
      vatRate: Number(form.vatRate),
      status: form.status,
      notes: form.notes || undefined,
    });
  };

  return (
    <div className="module-page">
      <div className="module-head">
        <div>
          <div className="eyebrow">Workspace / Claims</div>
          <h1>Claims register</h1>
          <p>Draft → Submitted → Approved → Paid. Overdue is detected automatically from the due date.</p>
        </div>
        <div className="head-actions">
          <button className="ghost-button" onClick={() => exportCsv("claims", rows)}>
            <Download size={15} /> Export
          </button>
          <button
            className="primary-button"
            onClick={() => {
              setForm(f => ({ ...f, projectId: projectFilter ?? (f.projectId || projects.data?.[0]?.id || 0) }));
              setShowForm(true);
            }}
          >
            <Plus size={17} /> New claim
          </button>
        </div>
      </div>

      <div className="module-summary">
        <Stat label="Claimed" value={money(totals.total, true)} />
        <Stat label="Collected" value={money(totals.collected, true)} tone="teal" />
        <Stat label="Outstanding" value={money(totals.outstanding, true)} tone={totals.outstanding > 0 ? "amber" : "teal"} />
      </div>

      <div className="panel module-panel">
        <div className="module-toolbar">
          <div className="search-box">
            <Search size={15} />
            <input placeholder="Search claim, client, milestone" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <div className="toolbar-right">
            {projectFilter && (
              <button className="mini-button" onClick={clearProjectFilter}>
                Clear project filter
              </button>
            )}
            <select className="select-inline" value={status} onChange={e => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {STATUSES.map(s => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {claimsQuery.isLoading ? (
          <Empty message="Loading claims…" />
        ) : rows.length === 0 ? (
          <Empty message="No claims in this view." />
        ) : (
          <div className="module-table">
            <div className="module-row module-header cols-7">
              <span>Claim</span>
              <span>Client / project</span>
              <span>Due</span>
              <span>Total</span>
              <span>Collected</span>
              <span>Outstanding</span>
              <span>Status / actions</span>
            </div>
            {rows.map(c => (
              <div className={`module-row cols-7 ${c.voided ? "row-voided" : ""}`} key={c.id}>
                <span className="claim-code">{c.claimCode}</span>
                <span>
                  <b>{c.clientName}</b>
                  <small>
                    {c.projectName} · {c.description}
                  </small>
                </span>
                <span className={c.daysOverdue > 0 ? "overdue" : ""}>
                  {dateLabel(c.dueDate)}
                  {c.daysOverdue > 0 && <small className="sub-amount">{c.daysOverdue}d late</small>}
                </span>
                <span className="amount">{money(c.totalAmount, true)}</span>
                <span className="amount">{money(c.collected, true)}</span>
                <span className={c.outstanding > 0 ? "amount overdue" : "amount"}>{money(c.outstanding, true)}</span>
                <span className="row-actions">
                  <Pill status={c.status} />
                  {c.status === "draft" && !c.voided && (
                    <button
                      className="mini-button"
                      title="Submit for approval"
                      onClick={() => setStatusMutation.mutate({ claimCode: c.claimCode, status: "submitted" })}
                    >
                      <Send size={13} />
                    </button>
                  )}
                  {c.status === "submitted" && !c.voided && (
                    <button
                      className="approve-button"
                      onClick={() => setStatusMutation.mutate({ claimCode: c.claimCode, status: "approved" })}
                    >
                      <Check size={12} /> Approve
                    </button>
                  )}
                  {!c.voided && c.outstanding > 0.009 && c.status !== "draft" && (
                    <button className="mini-button" title="Record collection" onClick={() => setPayFor(c)}>
                      <Wallet size={13} />
                    </button>
                  )}
                  {!c.voided && (
                    <button
                      className="mini-button danger"
                      title="Void"
                      onClick={() => {
                        const reason = window.prompt("Reason for voiding this claim?");
                        if (reason && reason.trim().length > 1) voidClaim.mutate({ claimCode: c.claimCode, reason });
                      }}
                    >
                      <Ban size={13} />
                    </button>
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {showForm && (
        <Modal wide kicker="Receivables" title="New claim" onClose={() => setShowForm(false)}>
          <FormGrid>
            <Field
              label="Project *"
              span
              hint={
                selectedProject
                  ? selectedProject.remaining !== null
                    ? `Contract value ${money(selectedProject.projectValue)} · remaining to claim: ${money(selectedProject.remaining)}${selectedProject.remaining < 0 ? " (already over budget)" : ""}`
                    : "No fixed contract value set on this project — any amount is accepted"
                  : "Client and company are inherited from the project"
              }
            >
              <select value={form.projectId} onChange={e => setForm({ ...form, projectId: Number(e.target.value) })}>
                <option value={0}>Select a project…</option>
                {(projects.data ?? []).map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.projectCode} — {p.name} ({p.clientName})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Claim date">
              <input type="date" value={form.claimDate} onChange={e => setForm({ ...form, claimDate: e.target.value })} />
            </Field>
            <Field label="Due date *">
              <input type="date" value={form.dueDate} onChange={e => setForm({ ...form, dueDate: e.target.value })} />
            </Field>
            <Field label="Description / milestone *" span>
              <input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
            </Field>
            <Field label="Amount (excl. VAT) *">
              <input type="number" value={form.amount} onChange={e => setForm({ ...form, amount: Number(e.target.value) })} />
            </Field>
            <Field label="VAT rate">
              <select value={form.vatRate} onChange={e => setForm({ ...form, vatRate: Number(e.target.value) })}>
                {vatRates.length === 0 && <option value={0}>0%</option>}
                {vatRates.map(v => (
                  <option key={v.id} value={Number(v.numericValue)}>
                    {v.name} ({v.numericValue}%)
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Initial status">
              <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value as any })}>
                <option value="draft">Draft</option>
                <option value="submitted">Submitted (needs approval)</option>
                <option value="approved">Approved</option>
              </select>
            </Field>
            <Field label="Notes">
              <input value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
            </Field>
          </FormGrid>
          <div className="calc-strip">
            <span>
              VAT <b>{money(vatAmount)}</b>
            </span>
            <span>
              Total <b>{money(Number(form.amount) + vatAmount)}</b>
            </span>
          </div>
          <button className="primary-button full" onClick={submitClaim} disabled={createClaim.isPending}>
            Create claim
          </button>
        </Modal>
      )}

      {payFor && (
        <Modal kicker={`Claim ${payFor.claimCode}`} title="Record collection" onClose={() => setPayFor(null)}>
          <p className="muted-line">
            {payFor.clientName} · outstanding {money(payFor.outstanding)}
          </p>
          <FormGrid>
            <Field label="Amount *">
              <input
                type="number"
                value={payment.amount}
                onChange={e => setPayment({ ...payment, amount: Number(e.target.value) })}
              />
            </Field>
            <Field label="Date">
              <input
                type="date"
                value={payment.collectionDate}
                onChange={e => setPayment({ ...payment, collectionDate: e.target.value })}
              />
            </Field>
            <Field label="Payment method">
              <select
                value={payment.paymentMethod}
                onChange={e => setPayment({ ...payment, paymentMethod: e.target.value })}
              >
                {paymentMethods.map(m => (
                  <option key={m.id}>{m.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Reference number">
              <input
                value={payment.referenceNumber}
                onChange={e => setPayment({ ...payment, referenceNumber: e.target.value })}
              />
            </Field>
            <Field label="Notes" span>
              <input value={payment.notes} onChange={e => setPayment({ ...payment, notes: e.target.value })} />
            </Field>
          </FormGrid>
          <button
            className="primary-button full"
            disabled={createCollection.isPending}
            onClick={() => {
              if (Number(payment.amount) <= 0) return toast.error("Amount must be greater than zero");
              createCollection.mutate({
                claimId: payFor.id,
                amount: Number(payment.amount),
                collectionDate: payment.collectionDate,
                paymentMethod: payment.paymentMethod,
                referenceNumber: payment.referenceNumber || undefined,
                notes: payment.notes || undefined,
              });
            }}
          >
            Save collection
          </button>
        </Modal>
      )}
    </div>
  );
}
