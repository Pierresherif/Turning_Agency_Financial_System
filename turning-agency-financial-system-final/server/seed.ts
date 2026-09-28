/**
 * Seeding.
 *
 * 1. Master data (services, departments, categories, VAT rates...) is ensured on
 *    every boot — it drives every dropdown and validation rule in the UI.
 * 2. A small demo dataset is inserted ONLY the first time the database is created
 *    (i.e. when there are no clients yet) so the dashboard is not empty.
 *    Set SEED_DEMO=false in .env to start with a completely empty system,
 *    or use Settings → "Clear transactional data" inside the app.
 */
import { sqlite } from "./database";
import * as db from "./db";

const MASTER_LOOKUPS: { category: string; name: string; nameAr?: string; numericValue?: number }[] = [
  ...["Creative", "Media", "Production", "Digital", "Events", "Strategy"].map(name => ({ category: "department", name })),
  ...["Corporate", "SME", "Government", "Agency", "Startup"].map(name => ({ category: "clientType", name })),
  ...["Real estate", "Construction", "FMCG", "Retail", "Healthcare", "Education", "Technology", "Public sector", "Hospitality"].map(
    name => ({ category: "industry", name })
  ),
  ...["Referral", "Website", "Cold outreach", "Event", "Existing client", "Social media"].map(name => ({
    category: "leadSource",
    name,
  })),
  ...["Bank transfer", "Cheque", "Cash", "Credit card", "Online payment"].map(name => ({
    category: "paymentMethod",
    name,
  })),
  ...[
    "Subcontractors",
    "Production costs",
    "Media buying",
    "Freelancers",
    "Software & tools",
    "Salaries",
    "Rent & utilities",
    "Petty cash / Sundries",
    "Travel",
    "Marketing",
    "Other",
  ].map(name => ({ category: "expenseCategory", name })),
  { category: "vatRate", name: "Zero rated", numericValue: 0 },
  { category: "vatRate", name: "Standard 14%", numericValue: 14 },
  { category: "vatRate", name: "Standard 15%", numericValue: 15 },
  { category: "vatRate", name: "Reduced 5%", numericValue: 5 },
  ...["Pierre Hanna", "Mariam Adel", "Omar Fathy"].map(name => ({ category: "accountManager", name })),
  ...["Youssef Kamal", "Nour Hassan"].map(name => ({ category: "salesRepresentative", name })),
  { category: "systemSettings", name: "reminderDays", numericValue: 7 },
];

const MASTER_SERVICES = [
  { name: "Brand identity", nameAr: "الهوية البصرية", department: "Creative", revenueType: "Project fee", costType: "Direct" },
  { name: "Content production", nameAr: "إنتاج المحتوى", department: "Production", revenueType: "Project fee", costType: "Direct" },
  { name: "Media buying", nameAr: "شراء المساحات الإعلانية", department: "Media", revenueType: "Commission", costType: "Pass-through" },
  { name: "Social media management", nameAr: "إدارة السوشيال ميديا", department: "Digital", revenueType: "Retainer", costType: "Direct" },
  { name: "Event activation", nameAr: "تنفيذ الفعاليات", department: "Events", revenueType: "Project fee", costType: "Direct" },
  { name: "Marketing strategy", nameAr: "الاستراتيجية التسويقية", department: "Strategy", revenueType: "Retainer", costType: "Indirect" },
];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const monthsAgo = (m: number, day = 5) => {
  const now = new Date();
  return iso(new Date(now.getFullYear(), now.getMonth() - m, day));
};
const daysFromNow = (n: number) => iso(new Date(Date.now() + n * 86400000));
const monthKey = (monthsBack: number) => {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - monthsBack, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
/** A tiny placeholder "receipt" image, used only for demo payroll data — every real
 *  payment made through the app requires an actual uploaded photo. */
const PLACEHOLDER_RECEIPT =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

export async function seed() {
  /* ----------------------------------------------------------- master data */
  for (const l of MASTER_LOOKUPS) {
    await db.createLookup(l);
  }
  const existingServices = await db.listServices();
  if (existingServices.length === 0) {
    for (const s of MASTER_SERVICES) await db.createService(s);
  }

  /* ------------------------------------------------------------ demo data */
  // Whether the demo dataset was already created (or explicitly skipped) is
  // tracked with a permanent flag — NOT by "are there zero clients right now".
  // Using Settings → Clear transactional data legitimately empties the clients
  // table, and that must never be mistaken for "this is a fresh install" on
  // the next restart, or the demo dataset would silently come back duplicated.
  const alreadyDecided = sqlite.prepare(`SELECT value FROM appSettings WHERE key='demoSeeded'`).get() as
    | { value: string }
    | undefined;
  if (alreadyDecided) return;

  // The flag itself is new — on a database that already has real data from
  // before this flag existed, just record "done" and stop, so we never
  // insert a second, duplicate demo dataset on top of real records.
  const clientCount = (sqlite.prepare(`SELECT COUNT(*) AS n FROM clients`).get() as { n: number }).n;
  if (clientCount > 0) {
    sqlite.prepare(`INSERT INTO appSettings (key, value) VALUES ('demoSeeded', 'done')`).run();
    return;
  }

  sqlite
    .prepare(`INSERT INTO appSettings (key, value) VALUES ('demoSeeded', ?)`)
    .run(process.env.SEED_DEMO === "false" ? "skipped" : "done");
  if (process.env.SEED_DEMO === "false") return;

  const services = await db.listServices();
  const svc = (name: string) => services.find(s => s.name === name)?.id;

  const demoClients = [
    {
      companyName: "Atlas Structures",
      companyNameAr: "أطلس للإنشاءات",
      clientType: "Corporate",
      industry: "Construction",
      contactPerson: "Hana Sami",
      jobTitle: "Marketing Director",
      email: "hana@atlas-structures.com",
      phone: "+20 100 111 2233",
      country: "Egypt",
      city: "Cairo",
      taxNumber: "EG-334-889-221",
      accountManager: "Pierre Hanna",
      salesRepresentative: "Youssef Kamal",
      leadSource: "Referral",
      paymentTermsDays: 30,
      creditLimit: 500000,
      preferredPaymentMethod: "Bank transfer",
    },
    {
      companyName: "Northline Group",
      companyNameAr: "مجموعة نورث لاين",
      clientType: "Government",
      industry: "Public sector",
      contactPerson: "Karim Naguib",
      jobTitle: "Procurement Manager",
      email: "finance@northline.co",
      phone: "+20 102 555 7788",
      country: "Egypt",
      city: "Alexandria",
      accountManager: "Mariam Adel",
      salesRepresentative: "Nour Hassan",
      leadSource: "Event",
      paymentTermsDays: 45,
      creditLimit: 750000,
      preferredPaymentMethod: "Cheque",
    },
    {
      companyName: "Mira Developments",
      companyNameAr: "ميرا للتطوير العقاري",
      clientType: "Corporate",
      industry: "Real estate",
      contactPerson: "Salma Fouad",
      jobTitle: "Brand Manager",
      email: "accounts@mira.dev",
      phone: "+20 106 909 4411",
      country: "Egypt",
      city: "Cairo",
      accountManager: "Omar Fathy",
      salesRepresentative: "Youssef Kamal",
      leadSource: "Website",
      paymentTermsDays: 30,
      creditLimit: 400000,
      preferredPaymentMethod: "Bank transfer",
    },
  ];

  const clientIds: number[] = [];
  for (const c of demoClients) clientIds.push((await db.createClient(c)).id);

  const demoProjects = [
    {
      clientId: clientIds[0],
      serviceId: svc("Brand identity"),
      name: "Warehouse Retrofit Campaign",
      status: "in_progress" as const,
      projectValue: 184000,
      progress: 72,
      startDate: monthsAgo(5, 1),
      endDate: daysFromNow(60),
    },
    {
      clientId: clientIds[1],
      serviceId: svc("Event activation"),
      name: "Civic Centre Fit-out Launch",
      status: "in_progress" as const,
      projectValue: 96500,
      progress: 48,
      startDate: monthsAgo(3, 10),
      endDate: daysFromNow(90),
    },
    {
      clientId: clientIds[2],
      serviceId: svc("Content production"),
      name: "Showroom Lighting Film",
      status: "completed" as const,
      projectValue: 42800,
      progress: 100,
      startDate: monthsAgo(4, 12),
      endDate: monthsAgo(1, 20),
    },
    {
      clientId: clientIds[0],
      serviceId: svc("Social media management"),
      name: "Atlas Always-On Social",
      status: "in_progress" as const,
      projectValue: 120000,
      progress: 55,
      startDate: monthsAgo(2, 1),
      endDate: daysFromNow(120),
    },
  ];

  const projectIds: number[] = [];
  for (const p of demoProjects) projectIds.push((await db.createProject(p)).id);

  const demoClaims = [
    { projectId: projectIds[0], claimDate: monthsAgo(5, 8), dueDate: monthsAgo(4, 8), description: "Milestone 1 — Discovery & concept", amount: 60000, vatRate: 14, status: "approved" as const },
    { projectId: projectIds[0], claimDate: monthsAgo(3, 6), dueDate: monthsAgo(2, 6), description: "Milestone 2 — Production", amount: 55000, vatRate: 14, status: "approved" as const },
    { projectId: projectIds[0], claimDate: monthsAgo(1, 4), dueDate: daysFromNow(12), description: "Milestone 3 — Rollout", amount: 48600, vatRate: 14, status: "submitted" as const },
    { projectId: projectIds[1], claimDate: monthsAgo(3, 14), dueDate: monthsAgo(1, 28), description: "Advance payment 40%", amount: 38600, vatRate: 14, status: "approved" as const },
    { projectId: projectIds[1], claimDate: monthsAgo(1, 14), dueDate: daysFromNow(20), description: "Progress claim 30%", amount: 28950, vatRate: 14, status: "approved" as const },
    { projectId: projectIds[2], claimDate: monthsAgo(4, 15), dueDate: monthsAgo(3, 15), description: "Full project fee", amount: 42800, vatRate: 14, status: "approved" as const },
    { projectId: projectIds[3], claimDate: monthsAgo(2, 2), dueDate: monthsAgo(1, 2), description: "Retainer — month 1", amount: 20000, vatRate: 14, status: "approved" as const },
    { projectId: projectIds[3], claimDate: monthsAgo(1, 2), dueDate: daysFromNow(-6), description: "Retainer — month 2", amount: 20000, vatRate: 14, status: "approved" as const },
  ];

  const claimIds: number[] = [];
  for (const c of demoClaims) claimIds.push((await db.createClaim(c)).id);

  const demoCollections = [
    { claimId: claimIds[0], collectionDate: monthsAgo(4, 10), amount: 68400, paymentMethod: "Bank transfer", referenceNumber: "TRF-88120" },
    { claimId: claimIds[1], collectionDate: monthsAgo(2, 9), amount: 62700, paymentMethod: "Bank transfer", referenceNumber: "TRF-88345" },
    { claimId: claimIds[3], collectionDate: monthsAgo(1, 29), amount: 44004, paymentMethod: "Cheque", referenceNumber: "CHQ-2291" },
    { claimId: claimIds[5], collectionDate: monthsAgo(3, 20), amount: 48792, paymentMethod: "Bank transfer", referenceNumber: "TRF-87014" },
    { claimId: claimIds[6], collectionDate: monthsAgo(1, 5), amount: 12000, paymentMethod: "Bank transfer", referenceNumber: "TRF-89002" },
  ];
  for (const c of demoCollections) await db.createCollection(c);

  const demoExpenses = [
    { projectId: projectIds[0], expenseDate: monthsAgo(5, 12), category: "Subcontractors", supplier: "Vertex Print House", description: "Large-format production", amount: 18400, vatRate: 14, paid: true, paymentMethod: "Bank transfer" },
    { projectId: projectIds[0], expenseDate: monthsAgo(3, 18), category: "Freelancers", supplier: "Studio Nine", description: "3D visualisation", amount: 9600, vatRate: 0, paid: true, paymentMethod: "Cash" },
    { projectId: projectIds[1], expenseDate: monthsAgo(2, 21), category: "Production costs", supplier: "Cairo Stage Works", description: "Stage build and rigging", amount: 22600, vatRate: 14, paid: false, paymentMethod: "Bank transfer" },
    { projectId: projectIds[2], expenseDate: monthsAgo(4, 19), category: "Production costs", supplier: "Lumen Films", description: "Film crew and equipment", amount: 14275, vatRate: 14, paid: true, paymentMethod: "Bank transfer" },
    { projectId: projectIds[3], expenseDate: monthsAgo(1, 8), category: "Media buying", supplier: "Meta Ads", description: "Paid social budget", amount: 12000, vatRate: 0, paid: true, paymentMethod: "Credit card" },
    { projectId: null, expenseDate: monthsAgo(0, 3), category: "Rent & utilities", supplier: "Nile Tower", description: "Office rent", amount: 24000, vatRate: 0, paid: false, paymentMethod: "Bank transfer" },
    { projectId: null, expenseDate: monthsAgo(2, 3), category: "Software & tools", supplier: "Adobe", description: "Creative Cloud licences", amount: 5400, vatRate: 14, paid: true, paymentMethod: "Credit card" },
  ];
  for (const e of demoExpenses) await db.createExpense(e);

  /* --------------------------------------------------------- employees / HR */
  const demoEmployees = [
    { name: "Laila Mostafa", nameAr: "ليلى مصطفى", position: "Creative Director", department: "Creative", email: "laila@turning.agency", phone: "+20 100 222 3344", hireDate: monthsAgo(28, 1), baseSalary: 32000, paymentMethod: "Bank transfer", status: "active" as const },
    { name: "Pierre Hanna", position: "Account Manager", department: "Strategy", email: "pierre@turning.agency", phone: "+20 101 333 4455", hireDate: monthsAgo(20, 1), baseSalary: 24000, paymentMethod: "Bank transfer", status: "active" as const },
    { name: "Mariam Adel", position: "Account Manager", department: "Strategy", email: "mariam@turning.agency", phone: "+20 102 444 5566", hireDate: monthsAgo(16, 1), baseSalary: 22000, paymentMethod: "Bank transfer", status: "active" as const },
    { name: "Youssef Kamal", position: "Media Buyer", department: "Media", email: "youssef@turning.agency", phone: "+20 103 555 6677", hireDate: monthsAgo(12, 1), baseSalary: 18000, paymentMethod: "Bank transfer", status: "active" as const },
    { name: "Nour Hassan", position: "Production Coordinator", department: "Production", email: "nour@turning.agency", phone: "+20 104 666 7788", hireDate: monthsAgo(9, 1), baseSalary: 16000, paymentMethod: "Cash", status: "active" as const },
  ];
  const employeeIds: number[] = [];
  for (const e of demoEmployees) employeeIds.push((await db.createEmployee(e)).id);

  // Last 2 months of payroll already run, for a realistic dashboard.
  for (const empId of employeeIds) {
    await db.createSalaryPayment({ employeeId: empId, periodMonth: monthKey(2), paymentDate: monthsAgo(2, 28), attachmentUrl: PLACEHOLDER_RECEIPT });
    await db.createSalaryPayment({ employeeId: empId, periodMonth: monthKey(1), paymentDate: monthsAgo(1, 28), attachmentUrl: PLACEHOLDER_RECEIPT });
  }

  await db.refreshAlerts();
  console.log("[seed] demo dataset created (set SEED_DEMO=false to skip)");
}
