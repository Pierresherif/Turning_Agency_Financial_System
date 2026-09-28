import { useState } from "react";
import { Ban, Download, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { dateLabel, exportCsv, money, today } from "@/lib/format";
import { Empty, Field, FormGrid, Modal, Stat } from "@/components/finance/Ui";

export default function Collections() {
  const utils = trpc.useUtils();
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    claimId: 0,
    amount: 0,
    collectionDate: today(),
    paymentMethod: "Bank transfer",
    referenceNumber: "",
    notes: "",
  });

  const collectionsQuery = trpc.finance.collections.useQuery({ search: search || undefined });
  const claims = trpc.finance.claims.useQuery({});
  const lookups = trpc.settings.lookups.useQuery();
  const paymentMethods = (lookups.data ?? []).filter(l => l.category === "paymentMethod" && l.active === 1);

  const openClaims = ((claims.data ?? []) as any[]).filter(c => c.outstanding > 0.009 && !c.voided && c.status !== "draft");

  const refresh = () => {
    utils.finance.collections.invalidate();
    utils.finance.claims.invalidate();
    utils.finance.summary.invalidate();
    utils.finance.clients.invalidate();
    utils.reports.invalidate();
  };

  const create = trpc.finance.createCollection.useMutation({
    onSuccess: r => {
      toast.success(`Collection ${r.collectionCode} recorded`);
      setShowForm(false);
      setForm(f => ({ ...f, amount: 0, referenceNumber: "", notes: "" }));
      refresh();
    },
    onError: e => toast.error(e.message),
  });

  const voidCollection = trpc.finance.voidCollection.useMutation({
    onSuccess: () => {
      toast.success("Receipt voided — the claim balance was recalculated");
      refresh();
    },
    onError: e => toast.error(e.message),
  });

  const rows = (collectionsQuery.data ?? []) as any[];
  const total = rows.filter(r => !r.voided).reduce((s, r) => s + r.amount, 0);
  const selectedClaim = openClaims.find(c => c.id === Number(form.claimId));

  return (
    <div className="module-page">
      <div className="module-head">
        <div>
          <div className="eyebrow">Workspace / Collections</div>
          <h1>Collections ledger</h1>
          <p>Every receipt is linked to a claim. Claim status updates itself as money arrives.</p>
        </div>
        <div className="head-actions">
          <button className="ghost-button" onClick={() => exportCsv("collections", rows)}>
            <Download size={15} /> Export
          </button>
          <button
            className="primary-button"
            onClick={() => {
              setForm(f => ({ ...f, claimId: openClaims[0]?.id ?? 0, amount: openClaims[0]?.outstanding ?? 0 }));
              setShowForm(true);
            }}
          >
            <Plus size={17} /> New collection
          </button>
        </div>
      </div>

      <div className="module-summary">
        <Stat label="Receipts" value={rows.length} />
        <Stat label="Total collected" value={money(total, true)} tone="teal" />
        <Stat label="Claims still open" value={openClaims.length} tone={openClaims.length ? "amber" : "teal"} />
      </div>

      <div className="panel module-panel">
        <div className="module-toolbar">
          <div className="search-box">
            <Search size={15} />
            <input placeholder="Search receipt, claim, client" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>

        {collectionsQuery.isLoading ? (
          <Empty message="Loading collections…" />
        ) : rows.length === 0 ? (
          <Empty message="No collections recorded yet." />
        ) : (
          <div className="module-table">
            <div className="module-row module-header cols-6">
              <span>Receipt</span>
              <span>Client / claim</span>
              <span>Date</span>
              <span>Amount</span>
              <span>Method</span>
              <span>Reference</span>
            </div>
            {rows.map(r => (
              <div className={`module-row cols-6 ${r.voided ? "row-voided" : ""}`} key={r.id}>
                <span className="claim-code">{r.collectionCode}</span>
                <span>
                  <b>{r.clientName}</b>
                  <small>
                    {r.claimCode} · {r.claimDescription}
                  </small>
                </span>
                <span>{dateLabel(r.collectionDate)}</span>
                <span className="amount">{money(r.amount, true)}</span>
                <span>{r.paymentMethod ?? "—"}</span>
                <span className="row-actions">
                  {r.referenceNumber ?? "—"}
                  {!r.voided && (
                    <button
                      className="mini-button danger"
                      title="Void receipt"
                      onClick={() => {
                        const reason = window.prompt("Reason for voiding this receipt?");
                        if (reason && reason.trim().length > 1) voidCollection.mutate({ id: r.id, reason });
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
        <Modal kicker="Cash in" title="Record collection" onClose={() => setShowForm(false)}>
          <FormGrid>
            <Field label="Claim *" span>
              <select
                value={form.claimId}
                onChange={e => {
                  const claim = openClaims.find(c => c.id === Number(e.target.value));
                  setForm({ ...form, claimId: Number(e.target.value), amount: claim?.outstanding ?? 0 });
                }}
              >
                <option value={0}>Select a claim…</option>
                {openClaims.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.claimCode} — {c.clientName} ({money(c.outstanding)} open)
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Amount *" hint={selectedClaim ? `Maximum ${money(selectedClaim.outstanding)}` : undefined}>
              <input type="number" value={form.amount} onChange={e => setForm({ ...form, amount: Number(e.target.value) })} />
            </Field>
            <Field label="Date">
              <input
                type="date"
                value={form.collectionDate}
                onChange={e => setForm({ ...form, collectionDate: e.target.value })}
              />
            </Field>
            <Field label="Payment method">
              <select value={form.paymentMethod} onChange={e => setForm({ ...form, paymentMethod: e.target.value })}>
                {paymentMethods.map(m => (
                  <option key={m.id}>{m.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Reference number">
              <input value={form.referenceNumber} onChange={e => setForm({ ...form, referenceNumber: e.target.value })} />
            </Field>
            <Field label="Notes" span>
              <input value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
            </Field>
          </FormGrid>
          <button
            className="primary-button full"
            disabled={create.isPending}
            onClick={() => {
              if (!form.claimId) return toast.error("Select the claim this money belongs to");
              if (Number(form.amount) <= 0) return toast.error("Amount must be greater than zero");
              create.mutate({
                claimId: Number(form.claimId),
                amount: Number(form.amount),
                collectionDate: form.collectionDate,
                paymentMethod: form.paymentMethod,
                referenceNumber: form.referenceNumber || undefined,
                notes: form.notes || undefined,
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
