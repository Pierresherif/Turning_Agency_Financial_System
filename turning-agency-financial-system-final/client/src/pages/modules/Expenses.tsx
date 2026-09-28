import { useState } from "react";
import { Ban, Download, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { dateLabel, exportCsv, money, today } from "@/lib/format";
import { Empty, Field, FormGrid, Modal, Stat } from "@/components/finance/Ui";

export default function Expenses() {
  const utils = trpc.useUtils();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    projectId: 0,
    expenseDate: today(),
    category: "",
    supplier: "",
    description: "",
    amount: 0,
    vatRate: 0,
    paymentMethod: "Bank transfer",
    referenceNumber: "",
    paid: false,
  });

  const expensesQuery = trpc.finance.expenses.useQuery({ search: search || undefined, category: category || undefined });
  const projects = trpc.finance.projects.useQuery({});
  const lookups = trpc.settings.lookups.useQuery();
  const categories = (lookups.data ?? []).filter(l => l.category === "expenseCategory" && l.active === 1);
  const paymentMethods = (lookups.data ?? []).filter(l => l.category === "paymentMethod" && l.active === 1);
  const vatRates = (lookups.data ?? []).filter(l => l.category === "vatRate" && l.active === 1);

  const refresh = () => {
    utils.finance.expenses.invalidate();
    utils.finance.summary.invalidate();
    utils.finance.projects.invalidate();
    utils.reports.invalidate();
  };

  const create = trpc.finance.createExpense.useMutation({
    onSuccess: r => {
      toast.success(`Expense ${r.expenseCode} recorded`);
      setShowForm(false);
      setForm(f => ({ ...f, description: "", amount: 0, referenceNumber: "" }));
      refresh();
    },
    onError: e => toast.error(e.message),
  });

  const update = trpc.finance.updateExpense.useMutation({ onSuccess: refresh, onError: e => toast.error(e.message) });
  const voidExpense = trpc.finance.voidExpense.useMutation({
    onSuccess: () => {
      toast.success("Expense voided");
      refresh();
    },
    onError: e => toast.error(e.message),
  });

  const rows = (expensesQuery.data ?? []) as any[];
  const live = rows.filter(r => !r.voided);
  const total = live.reduce((s, r) => s + r.totalAmount, 0);
  const unpaid = live.filter(r => r.paid === 0).reduce((s, r) => s + r.totalAmount, 0);

  return (
    <div className="module-page">
      <div className="module-head">
        <div>
          <div className="eyebrow">Workspace / Expenses</div>
          <h1>Expense register</h1>
          <p>Project-linked costs feed profitability; the rest lands in operating expenses.</p>
        </div>
        <div className="head-actions">
          <button className="ghost-button" onClick={() => exportCsv("expenses", rows)}>
            <Download size={15} /> Export
          </button>
          <button
            className="primary-button"
            onClick={() => {
              setForm(f => ({ ...f, category: f.category || categories[0]?.name || "Other" }));
              setShowForm(true);
            }}
          >
            <Plus size={17} /> New expense
          </button>
        </div>
      </div>

      <div className="module-summary">
        <Stat label="Entries" value={live.length} />
        <Stat label="Total cost" value={money(total, true)} />
        <Stat label="Unpaid" value={money(unpaid, true)} tone={unpaid > 0 ? "amber" : "teal"} />
      </div>

      <div className="panel module-panel">
        <div className="module-toolbar">
          <div className="search-box">
            <Search size={15} />
            <input placeholder="Search description, supplier, project" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="select-inline" value={category} onChange={e => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {categories.map(c => (
              <option key={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        {expensesQuery.isLoading ? (
          <Empty message="Loading expenses…" />
        ) : rows.length === 0 ? (
          <Empty message="No expenses recorded yet." />
        ) : (
          <div className="module-table">
            <div className="module-row module-header cols-7">
              <span>Code</span>
              <span>Description</span>
              <span>Category</span>
              <span>Project</span>
              <span>Date</span>
              <span>Total</span>
              <span>Status</span>
            </div>
            {rows.map(e => (
              <div className={`module-row cols-7 ${e.voided ? "row-voided" : ""}`} key={e.id}>
                <span className="claim-code">{e.expenseCode}</span>
                <span>
                  <b>{e.description}</b>
                  <small>{e.supplier ?? "—"}</small>
                </span>
                <span>{e.category}</span>
                <span>{e.projectName ?? "Operating"}</span>
                <span>{dateLabel(e.expenseDate)}</span>
                <span className="amount">{money(e.totalAmount, true)}</span>
                <span className="row-actions">
                  <button
                    className={`mini-button ${e.paid ? "mini-on" : ""}`}
                    disabled={!!e.voided}
                    onClick={() => update.mutate({ id: e.id, paid: e.paid !== 1 })}
                  >
                    {e.paid ? "Paid" : "Unpaid"}
                  </button>
                  {!e.voided && (
                    <button
                      className="mini-button danger"
                      title="Void"
                      onClick={() => {
                        const reason = window.prompt("Reason for voiding this expense?");
                        if (reason && reason.trim().length > 1) voidExpense.mutate({ id: e.id, reason });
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
        <Modal wide kicker="Cash out" title="New expense" onClose={() => setShowForm(false)}>
          <FormGrid>
            <Field label="Description *" span>
              <input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
            </Field>
            <Field label="Category *">
              <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
                {categories.map(c => (
                  <option key={c.id}>{c.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Supplier / vendor">
              <input value={form.supplier} onChange={e => setForm({ ...form, supplier: e.target.value })} />
            </Field>
            <Field label="Project" hint="Leave empty for general operating cost">
              <select value={form.projectId} onChange={e => setForm({ ...form, projectId: Number(e.target.value) })}>
                <option value={0}>Operating expense (no project)</option>
                {(projects.data ?? []).map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.projectCode} — {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Date">
              <input type="date" value={form.expenseDate} onChange={e => setForm({ ...form, expenseDate: e.target.value })} />
            </Field>
            <Field label="Amount (excl. VAT) *">
              <input type="number" value={form.amount} onChange={e => setForm({ ...form, amount: Number(e.target.value) })} />
            </Field>
            <Field label="VAT rate">
              <select value={form.vatRate} onChange={e => setForm({ ...form, vatRate: Number(e.target.value) })}>
                <option value={0}>0%</option>
                {vatRates.map(v => (
                  <option key={v.id} value={Number(v.numericValue)}>
                    {v.name} ({v.numericValue}%)
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Payment method">
              <select value={form.paymentMethod} onChange={e => setForm({ ...form, paymentMethod: e.target.value })}>
                {paymentMethods.map(m => (
                  <option key={m.id}>{m.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Reference">
              <input value={form.referenceNumber} onChange={e => setForm({ ...form, referenceNumber: e.target.value })} />
            </Field>
            <Field label="Payment status">
              <select value={form.paid ? "paid" : "unpaid"} onChange={e => setForm({ ...form, paid: e.target.value === "paid" })}>
                <option value="unpaid">Unpaid</option>
                <option value="paid">Paid</option>
              </select>
            </Field>
          </FormGrid>
          <div className="calc-strip">
            <span>
              VAT <b>{money((Number(form.amount) * Number(form.vatRate)) / 100)}</b>
            </span>
            <span>
              Total <b>{money(Number(form.amount) * (1 + Number(form.vatRate) / 100))}</b>
            </span>
          </div>
          <button
            className="primary-button full"
            disabled={create.isPending}
            onClick={() => {
              if (form.description.trim().length < 2) return toast.error("Description is required");
              if (Number(form.amount) <= 0) return toast.error("Amount must be greater than zero");
              create.mutate({
                projectId: form.projectId ? Number(form.projectId) : null,
                expenseDate: form.expenseDate,
                category: form.category || "Other",
                supplier: form.supplier || undefined,
                description: form.description,
                amount: Number(form.amount),
                vatRate: Number(form.vatRate),
                paymentMethod: form.paymentMethod,
                referenceNumber: form.referenceNumber || undefined,
                paid: form.paid,
              });
            }}
          >
            Save expense
          </button>
        </Modal>
      )}
    </div>
  );
}
