import { useState } from "react";
import { Download } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { dateLabel, exportCsv, money, monthLabel, pct, periodRange, type PeriodKey } from "@/lib/format";
import { Bar, Empty, PeriodPicker, Stat } from "@/components/finance/Ui";

const TABS = ["Revenue", "Receivables", "Profitability", "P&L", "Cash flow"] as const;

export default function Reports() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Revenue");
  const [period, setPeriod] = useState<PeriodKey>("all");
  const range = periodRange(period);

  const revenue = trpc.reports.revenue.useQuery({ from: range.from, to: range.to });
  const aging = trpc.reports.aging.useQuery();
  const profitability = trpc.reports.profitability.useQuery();
  const pnl = trpc.reports.pnl.useQuery({ from: range.from, to: range.to });
  const cash = trpc.reports.cashFlow.useQuery({ months: 6 });

  return (
    <div className="module-page">
      <div className="module-head">
        <div>
          <div className="eyebrow">Workspace / Reports</div>
          <h1>Financial intelligence</h1>
          <p>Every report reconciles to the underlying claims, collections and expenses.</p>
        </div>
      </div>

      <div className="tab-bar-row">
        <div className="tab-bar">
          {TABS.map(t => (
            <button key={t} className={`tab ${tab === t ? "tab-active" : ""}`} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>
        {(tab === "Revenue" || tab === "P&L") && <PeriodPicker value={period} onChange={setPeriod} />}
      </div>

      {tab === "Revenue" && (
        <div className="report-grid">
          <div className="panel report-panel">
            <div className="panel-head">
              <div>
                <div className="panel-kicker">Contribution</div>
                <h2>Revenue by service</h2>
              </div>
              <button className="ghost-button" onClick={() => exportCsv("revenue-by-service", revenue.data?.byService ?? [])}>
                <Download size={14} /> CSV
              </button>
            </div>
            {(revenue.data?.byService ?? []).length === 0 ? (
              <Empty message="No revenue booked yet." />
            ) : (
              <div className="bar-list">
                {revenue.data!.byService.map(r => (
                  <div key={r.label}>
                    <div className="bar-head">
                      <span>{r.label}</span>
                      <b>{money(r.value, true)}</b>
                    </div>
                    <Bar value={r.share} max={100} />
                    <small>{pct(r.share)} of total</small>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="panel report-panel">
            <div className="panel-head">
              <div>
                <div className="panel-kicker">Top accounts</div>
                <h2>Revenue by client</h2>
              </div>
            </div>
            <div className="mini-table head-row">
              <div className="mini-head">
                <span>Client</span>
                <span>Booked</span>
                <span>Collected</span>
              </div>
              {(revenue.data?.byClient ?? []).map(c => (
                <div key={c.label}>
                  <span>{c.label}</span>
                  <span className="amount">{money(c.value, true)}</span>
                  <span className="amount">{money(c.collected, true)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="panel report-panel">
            <div className="panel-head">
              <div>
                <div className="panel-kicker">Structure</div>
                <h2>Revenue by department</h2>
              </div>
            </div>
            <div className="bar-list">
              {(revenue.data?.byDepartment ?? []).map(d => (
                <div key={d.label}>
                  <div className="bar-head">
                    <span>{d.label}</span>
                    <b>{money(d.value, true)}</b>
                  </div>
                  <Bar value={d.share} max={100} color="#e4a84b" />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "Receivables" && (
        <>
          <div className="module-summary">
            {(aging.data ?? []).map(b => (
              <Stat key={b.label} label={`${b.label} days`} value={money(b.value, true)} tone={b.label === "90+" && b.value > 0 ? "red" : undefined} />
            ))}
          </div>
          <div className="panel report-panel">
            <div className="panel-head">
              <div>
                <div className="panel-kicker">Aging</div>
                <h2>Outstanding balance by bucket</h2>
              </div>
              <button className="ghost-button" onClick={() => exportCsv("receivables-aging", aging.data ?? [])}>
                <Download size={14} /> CSV
              </button>
            </div>
            <div className="bar-list">
              {(aging.data ?? []).map(b => {
                const max = Math.max(...(aging.data ?? []).map(x => x.value), 1);
                return (
                  <div key={b.label}>
                    <div className="bar-head">
                      <span>
                        {b.label} · {b.count} claim(s)
                      </span>
                      <b>{money(b.value, true)}</b>
                    </div>
                    <Bar value={b.value} max={max} color={b.label === "Current" ? "#16c1b7" : b.label === "90+" ? "#c96849" : "#e4a84b"} />
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {tab === "Profitability" && (
        <div className="panel report-panel">
          <div className="panel-head">
            <div>
              <div className="panel-kicker">Delivery margin</div>
              <h2>Project profitability</h2>
            </div>
            <button className="ghost-button" onClick={() => exportCsv("profitability", profitability.data ?? [])}>
              <Download size={14} /> CSV
            </button>
          </div>
          {(profitability.data ?? []).length === 0 ? (
            <Empty message="No projects to analyse yet." />
          ) : (
            <div className="module-table">
              <div className="module-row module-header cols-6">
                <span>Code</span>
                <span>Project / client</span>
                <span>Revenue</span>
                <span>Direct cost</span>
                <span>Profit</span>
                <span>Margin</span>
              </div>
              {(profitability.data ?? []).map((p: any) => (
                <div className="module-row cols-6" key={p.projectCode}>
                  <span className="claim-code">{p.projectCode}</span>
                  <span>
                    <b>{p.name}</b>
                    <small>{p.clientName}</small>
                  </span>
                  <span className="amount">{money(p.revenue, true)}</span>
                  <span className="amount">{money(p.cost, true)}</span>
                  <span className={p.profit < 0 ? "amount overdue" : "amount"}>{money(p.profit, true)}</span>
                  <span className={p.margin < 20 ? "amount overdue" : "amount teal-text"}>{pct(p.margin)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "P&L" && pnl.data && (
        <div className="report-grid">
          <div className="panel report-panel">
            <div className="panel-head">
              <div>
                <div className="panel-kicker">Company</div>
                <h2>Profit &amp; loss</h2>
              </div>
            </div>
            <div className="pnl-list">
              <div>
                <span>Revenue (net of VAT)</span>
                <b>{money(pnl.data.revenue)}</b>
              </div>
              <div>
                <span>VAT charged</span>
                <b>{money(pnl.data.vat)}</b>
              </div>
              <div>
                <span>Direct project costs</span>
                <b>-{money(pnl.data.directCost)}</b>
              </div>
              <div className="pnl-total">
                <span>Gross profit</span>
                <b>
                  {money(pnl.data.grossProfit)} <em>({pct(pnl.data.grossMargin)})</em>
                </b>
              </div>
              <div>
                <span>Operating expenses</span>
                <b>-{money(pnl.data.opex)}</b>
              </div>
              <div className="pnl-total">
                <span>Net profit</span>
                <b className={pnl.data.netProfit < 0 ? "overdue" : "teal-text"}>
                  {money(pnl.data.netProfit)} <em>({pct(pnl.data.netMargin)})</em>
                </b>
              </div>
            </div>
          </div>
          <div className="panel report-panel">
            <div className="panel-head">
              <div>
                <div className="panel-kicker">Cost structure</div>
                <h2>Expenses by category</h2>
              </div>
            </div>
            <div className="bar-list">
              {pnl.data.byCategory.map(c => {
                const max = Math.max(...pnl.data!.byCategory.map(x => x.value), 1);
                return (
                  <div key={c.label}>
                    <div className="bar-head">
                      <span>{c.label}</span>
                      <b>{money(c.value, true)}</b>
                    </div>
                    <Bar value={c.value} max={max} color="#7d8798" />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === "Cash flow" && cash.data && (
        <>
          <div className="panel report-panel">
            <div className="panel-head">
              <div>
                <div className="panel-kicker">Movement</div>
                <h2>Monthly cash flow</h2>
              </div>
              <button className="ghost-button" onClick={() => exportCsv("cash-flow", cash.data!.rows)}>
                <Download size={14} /> CSV
              </button>
            </div>
            <div className="module-table">
              <div className="module-row module-header cols-6">
                <span>Month</span>
                <span>Opening</span>
                <span>Inflow</span>
                <span>Outflow</span>
                <span>Net</span>
                <span>Closing</span>
              </div>
              {cash.data.rows.map(r => (
                <div className="module-row cols-6" key={r.month}>
                  <span className="claim-code">{monthLabel(r.month)}</span>
                  <span className="amount">{money(r.opening, true)}</span>
                  <span className="amount teal-text">{money(r.inflow, true)}</span>
                  <span className="amount">{money(r.outflow, true)}</span>
                  <span className={r.net < 0 ? "amount overdue" : "amount"}>{money(r.net, true)}</span>
                  <span className="amount">{money(r.closing, true)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="report-grid">
            <div className="panel report-panel">
              <div className="panel-head">
                <div>
                  <div className="panel-kicker">Forecast</div>
                  <h2>Expected collections</h2>
                </div>
              </div>
              <div className="mini-table">
                {cash.data.expected.length === 0 ? (
                  <Empty message="Nothing scheduled." />
                ) : (
                  cash.data.expected.map((e: any) => (
                    <div key={e.claimCode}>
                      <span className="claim-code">{e.claimCode}</span>
                      <span>{e.clientName}</span>
                      <span>{dateLabel(e.dueDate)}</span>
                      <span className="amount">{money(e.expected, true)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
            <div className="panel report-panel">
              <div className="panel-head">
                <div>
                  <div className="panel-kicker">Committed</div>
                  <h2>Unpaid expenses</h2>
                </div>
              </div>
              <div className="mini-table">
                {cash.data.committed.length === 0 ? (
                  <Empty message="Nothing outstanding." />
                ) : (
                  cash.data.committed.map((e: any) => (
                    <div key={e.expenseCode}>
                      <span className="claim-code">{e.expenseCode}</span>
                      <span>{e.description}</span>
                      <span>{dateLabel(e.expenseDate)}</span>
                      <span className="amount">{money(e.totalAmount, true)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
