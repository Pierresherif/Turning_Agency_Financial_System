import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Bell,
  BriefcaseBusiness,
  CircleDollarSign,
  FileText,
  LayoutDashboard,
  LogOut,
  PieChart,
  Receipt,
  Settings2,
  UserRound,
  Users,
  WalletCards,
} from "lucide-react";
import { allowedPages } from "@/lib/permissions";
import { trpc } from "@/lib/trpc";
import { dateLabel, money, monthLabel, pct } from "@/lib/format";
import { Empty, Pill } from "@/components/finance/Ui";
import Clients from "./modules/Clients";
import Projects from "./modules/Projects";
import Claims from "./modules/Claims";
import Collections from "./modules/Collections";
import Expenses from "./modules/Expenses";
import Employees from "./modules/Employees";
import Reports from "./modules/Reports";
import SettingsPage from "./modules/SettingsPage";

const NAV = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Clients", icon: Users },
  { label: "Projects", icon: BriefcaseBusiness },
  { label: "Claims", icon: FileText },
  { label: "Collections", icon: WalletCards },
  { label: "Expenses", icon: Receipt },
  { label: "Employees", icon: UserRound },
  { label: "Reports", icon: PieChart },
];

export default function Home() {
  const [active, setActive] = useState("Overview");
  const [projectFilter, setProjectFilter] = useState<number | null>(null);
  const [showAlerts, setShowAlerts] = useState(false);

  const utils = trpc.useUtils();
  const me = trpc.auth.me.useQuery();
  const logoutMutation = trpc.auth.logout.useMutation({
    onSuccess: () => {
      utils.auth.me.invalidate();
    },
  });
  const handleLogout = () => logoutMutation.mutate();
  const visiblePages = allowedPages(me.data?.role);
  const canSeeClaims = visiblePages.includes("Claims" as any);
  const canSeeProjects = visiblePages.includes("Projects" as any);
  const canSeeReports = visiblePages.includes("Reports" as any);
  const summary = trpc.finance.summary.useQuery();
  // These power optional Overview widgets. Only fetched when the role can actually
  // reach the page they come from — otherwise the request 403s for no benefit and
  // the widget has nothing to show anyway, so we just hide it instead.
  const trend = trpc.reports.trend.useQuery({ months: 6 }, { enabled: canSeeReports });
  const claims = trpc.finance.claims.useQuery({}, { enabled: canSeeClaims });
  const projects = trpc.finance.projects.useQuery({}, { enabled: canSeeProjects });
  const aging = trpc.reports.aging.useQuery(undefined, { enabled: canSeeReports });
  const alerts = trpc.alerts.list.useQuery();

  const markAllRead = trpc.alerts.markAllRead.useMutation({ onSuccess: () => utils.alerts.invalidate() });

  const unread = (alerts.data ?? []).filter(a => !a.readAt);
  const pendingApprovals = ((claims.data ?? []) as any[]).filter(c => c.status === "submitted").length;

  const openProjectClaims = (projectId: number) => {
    setProjectFilter(projectId);
    setActive("Claims");
  };

  const userName = me.data?.name ?? "there";
  const initial = userName.slice(0, 1).toUpperCase();
  const visibleNav = NAV.filter(n => visiblePages.includes(n.label as any));
  const canSeeSettings = visiblePages.includes("Settings" as any);

  useEffect(() => {
    if (me.data && !visiblePages.includes(active as any)) {
      setActive("Overview");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.data?.role]);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">TA</div>
          <div>
            <div className="brand-name">Turning Agency</div>
            <div className="brand-sub">Financial OS</div>
          </div>
        </div>
        <div className="side-label">Workspace</div>
        <nav>
          {visibleNav.map(({ label, icon: Icon }) => (
            <button
              type="button"
              key={label}
              aria-pressed={active === label}
              onClick={() => {
                setActive(label);
                if (label !== "Claims") setProjectFilter(null);
              }}
              className={`nav-item ${active === label ? "active" : ""}`}
            >
              <Icon size={17} />
              <span>{label}</span>
              {label === "Claims" && pendingApprovals > 0 && <span className="nav-badge">{pendingApprovals}</span>}
            </button>
          ))}
        </nav>
        {canSeeSettings && (
          <>
            <div className="side-label control-label">Control</div>
            <button type="button" onClick={() => setActive("Settings")} className={`nav-item ${active === "Settings" ? "active" : ""}`}>
              <Settings2 size={17} />
              <span>Settings</span>
            </button>
          </>
        )}
        <div className="sidebar-bottom">
          <div className="system-status">
            <span className="status-dot" />
            Data saved locally · always in sync
          </div>
          <div className="user-card">
            <div className="avatar">{initial}</div>
            <div>
              <div className="user-name">{userName}</div>
              <div className="user-role">{me.data?.role?.replace("_", " ") ?? "user"}</div>
            </div>
            <button className="icon-button" title="Log out" onClick={handleLogout}>
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">
            <span>Turning Agency</span>
            <b>/</b>
            <strong>{active}</strong>
          </div>
          <div className="top-actions">
            <button className="icon-button" onClick={() => setShowAlerts(v => !v)} aria-label="Notifications">
              <Bell size={18} />
              {unread.length > 0 && <span className="notification-dot" />}
            </button>
            <div className="top-divider" />
            <div className="mini-avatar">{initial}</div>
            <span className="top-name">{userName}</span>
            <button className="icon-button" title="Log out" onClick={handleLogout}>
              <LogOut size={16} />
            </button>
          </div>
        </header>

        {showAlerts && (
          <div className="alerts-panel">
            <div className="alerts-head">
              <strong>Notifications</strong>
              <button className="mini-button" onClick={() => markAllRead.mutate()}>
                Mark all read
              </button>
            </div>
            {(alerts.data ?? []).length === 0 ? (
              <p className="muted-line">Nothing needs your attention.</p>
            ) : (
              <ul>
                {(alerts.data ?? []).slice(0, 12).map(a => (
                  <li key={a.id} className={a.readAt ? "read" : ""}>
                    <i className={`dot dot-${a.severity}`} />
                    <div>
                      <b>{a.title}</b>
                      <small>{a.message ?? ""}</small>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="page-content">
          {active === "Overview" && (
            <Overview
              summary={summary.data}
              trend={trend.data ?? []}
              claims={(claims.data ?? []) as any[]}
              projects={(projects.data ?? []) as any[]}
              aging={aging.data ?? []}
              userName={userName}
              onNavigate={setActive}
              canSeeClaims={canSeeClaims}
              canSeeProjects={canSeeProjects}
              canSeeReports={canSeeReports}
            />
          )}
          {active === "Clients" && <Clients />}
          {active === "Projects" && <Projects onOpenClaims={openProjectClaims} />}
          {active === "Claims" && <Claims projectFilter={projectFilter} clearProjectFilter={() => setProjectFilter(null)} />}
          {active === "Collections" && <Collections />}
          {active === "Expenses" && <Expenses />}
          {active === "Employees" && <Employees />}
          {active === "Reports" && <Reports />}
          {active === "Settings" && canSeeSettings && <SettingsPage />}

          <footer className="footer">
            <span>Turning Agency Financial OS · Client → Project → Claim → Collection</span>
            <span>Local database · nothing is lost on refresh</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

function Overview({
  summary,
  trend,
  claims,
  projects,
  aging,
  userName,
  onNavigate,
  canSeeClaims,
  canSeeProjects,
  canSeeReports,
}: {
  summary?: any;
  trend: { month: string; revenue: number; collected: number; expenses: number }[];
  claims: any[];
  projects: any[];
  aging: { label: string; value: number; count: number }[];
  userName: string;
  onNavigate: (page: string) => void;
  canSeeClaims: boolean;
  canSeeProjects: boolean;
  canSeeReports: boolean;
}) {
  const attention = useMemo(
    () =>
      claims
        .filter(c => !c.voided && ["submitted", "overdue", "partially_paid", "approved"].includes(c.status))
        .sort((a, b) => (a.status === "overdue" ? -1 : 0) - (b.status === "overdue" ? -1 : 0))
        .slice(0, 6),
    [claims]
  );

  const active = projects.filter(p => ["new", "in_progress", "on_hold"].includes(p.status));
  const byStatus = {
    in_progress: projects.filter(p => p.status === "in_progress").length,
    on_hold: projects.filter(p => p.status === "on_hold").length,
    completed: projects.filter(p => p.status === "completed").length,
  };
  const portfolio = projects.reduce((s, p) => s + Number(p.projectValue || 0), 0);
  const totalProjects = Math.max(projects.length, 1);
  const donut = `conic-gradient(#16c1b7 0 ${(byStatus.in_progress / totalProjects) * 100}%, #e4a84b ${(byStatus.in_progress / totalProjects) * 100}% ${((byStatus.in_progress + byStatus.on_hold) / totalProjects) * 100}%, #9aa5b1 ${((byStatus.in_progress + byStatus.on_hold) / totalProjects) * 100}% 100%)`;

  const max = Math.max(...trend.flatMap(t => [t.revenue, t.collected]), 1);
  const points = (key: "revenue" | "collected") =>
    trend
      .map((t, i) => {
        const x = trend.length > 1 ? (i / (trend.length - 1)) * 700 : 0;
        const y = 210 - (t[key] / max) * 190;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{today}</div>
          <h1>Good day, {userName.split(" ")[0]}.</h1>
          <p>Live figures, calculated from your claims, collections and expenses.</p>
        </div>
      </div>

      <section className="kpi-grid">
        <Kpi label="Revenue booked" value={money(summary?.revenue, true)} note={`${summary?.claimCount ?? 0} claims`} icon={<CircleDollarSign size={18} />} />
        <Kpi label="Collected" value={money(summary?.collected, true)} note={`${pct(summary?.collectionRate ?? 0)} collection rate`} icon={<WalletCards size={18} />} />
        <Kpi label="Outstanding" value={money(summary?.outstanding, true)} note={`${summary?.overdue ?? 0} overdue claims`} tone={summary?.overdue ? "down" : "up"} icon={<FileText size={18} />} />
        <Kpi label="Net profit" value={money(summary?.netProfit, true)} note={`${pct(summary?.profitMargin ?? 0)} margin · ${money(summary?.expenses, true)} cost`} tone={(summary?.netProfit ?? 0) >= 0 ? "up" : "down"} icon={<Receipt size={18} />} />
      </section>

      <section className="dashboard-grid">
        {canSeeReports && (
          <div className="panel cash-panel">
          <div className="panel-head">
            <div>
              <div className="panel-kicker">Cash position</div>
              <h2>Revenue &amp; collections</h2>
            </div>
            <button className="text-button" onClick={() => onNavigate("Reports")}>
              Reports <ArrowUpRight size={15} />
            </button>
          </div>
          <div className="chart-legend">
            <span>
              <i className="legend-line teal" />
              Revenue
            </span>
            <span>
              <i className="legend-line amber" />
              Collections
            </span>
          </div>
          <div className="chart">
            <div className="y-labels">
              <span>{money(max, true)}</span>
              <span>{money(max * 0.75, true)}</span>
              <span>{money(max * 0.5, true)}</span>
              <span>{money(max * 0.25, true)}</span>
              <span>0</span>
            </div>
            <div className="chart-area">
              <div className="grid-lines">
                <i />
                <i />
                <i />
                <i />
                <i />
              </div>
              <svg viewBox="0 0 700 230" preserveAspectRatio="none" className="chart-svg">
                <polyline points={points("revenue")} fill="none" stroke="#16c1b7" strokeWidth="3" />
                <polyline points={points("collected")} fill="none" stroke="#e4a84b" strokeWidth="3" strokeDasharray="6 6" />
              </svg>
              <div className="x-labels">
                {trend.map(t => (
                  <span key={t.month}>{monthLabel(t.month)}</span>
                ))}
              </div>
            </div>
          </div>
        </div>
        )}

        {canSeeProjects && (
        <div className="panel health-panel">
          <div className="panel-head">
            <div>
              <div className="panel-kicker">Portfolio health</div>
              <h2>Projects at a glance</h2>
            </div>
          </div>
          <div className="donut-wrap">
            <div className="donut" style={{ background: donut }}>
              <div>
                <strong>{active.length}</strong>
                <span>active projects</span>
              </div>
            </div>
            <div className="health-list">
              <div>
                <span className="health-dot teal-dot" />
                <span>In progress</span>
                <b>{byStatus.in_progress}</b>
              </div>
              <div>
                <span className="health-dot amber-dot" />
                <span>On hold</span>
                <b>{byStatus.on_hold}</b>
              </div>
              <div>
                <span className="health-dot slate-dot" />
                <span>Completed</span>
                <b>{byStatus.completed}</b>
              </div>
            </div>
          </div>
          <div className="health-footer">
            <span>Portfolio value</span>
            <strong>{money(portfolio, true)}</strong>
          </div>
        </div>
        )}
      </section>

      {(canSeeClaims || canSeeReports) && (
        <section className="lower-grid">
          {canSeeClaims && (
            <div className="panel table-panel">
              <div className="panel-head">
                <div>
                  <div className="panel-kicker">Receivables</div>
                  <h2>Claims requiring attention</h2>
                </div>
                <button className="text-button" onClick={() => onNavigate("Claims")}>
                  View all <ArrowUpRight size={15} />
                </button>
              </div>
              {attention.length === 0 ? (
                <Empty message="Nothing outstanding — every claim is settled." />
              ) : (
                <div className="claim-table">
                  <div className="table-row table-header">
                    <span>Claim</span>
                    <span>Client / project</span>
                    <span>Due date</span>
                    <span>Outstanding</span>
                    <span>Status</span>
                  </div>
                  {attention.map(c => (
                    <div className="table-row" key={c.id}>
                      <span className="claim-code">{c.claimCode}</span>
                      <span>
                        <b>{c.clientName}</b>
                        <small>{c.projectName}</small>
                      </span>
                      <span className={c.daysOverdue > 0 ? "overdue" : ""}>{dateLabel(c.dueDate)}</span>
                      <span className="amount">{money(c.outstanding, true)}</span>
                      <span>
                        <Pill status={c.status} />
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {canSeeReports && (
            <div className="panel project-panel">
              <div className="panel-head">
                <div>
                  <div className="panel-kicker">Ageing</div>
                  <h2>Receivables buckets</h2>
                </div>
                <button className="text-button" onClick={() => onNavigate("Reports")}>
                  Details <ArrowUpRight size={15} />
                </button>
              </div>
              <div className="bar-list compact">
                {aging.map(b => {
                  const bucketMax = Math.max(...aging.map(x => x.value), 1);
                  return (
                    <div key={b.label}>
                      <div className="bar-head">
                        <span>{b.label}</span>
                        <b>{money(b.value, true)}</b>
                      </div>
                      <div className="progress-line">
                        <i
                          style={{
                            width: `${Math.min(100, (b.value / bucketMax) * 100)}%`,
                            background: b.label === "Current" ? "#16c1b7" : b.label === "90+" ? "#c96849" : "#e4a84b",
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}

function Kpi({
  label,
  value,
  note,
  icon,
  tone = "up",
}: {
  label: string;
  value: string;
  note: string;
  icon: React.ReactNode;
  tone?: "up" | "down";
}) {
  return (
    <div className="kpi-card">
      <div className="kpi-top">
        <span className="kpi-icon">{icon}</span>
        <span className={`change ${tone}`} />
      </div>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-note">{note}</div>
    </div>
  );
}
