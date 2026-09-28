import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { clearLocalSession, issueLocalSession } from "./_core/localAuth";
import { verifyPassword } from "./_core/password";
import { systemRouter } from "./_core/systemRouter";
import { adminProcedure, pageProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import * as db from "./db";

const CLAIM_STATUS = z.enum(["draft", "submitted", "approved", "partially_paid", "paid", "overdue", "cancelled"]);
const PROJECT_STATUS = z.enum(["new", "in_progress", "on_hold", "completed", "cancelled"]);
const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD format");
const money = z.number().nonnegative();

const actorOf = (ctx: { user: { id: number; name: string | null } }) => ({ id: ctx.user.id, name: ctx.user.name });

const clientInput = z.object({
  companyName: z.string().min(2),
  companyNameAr: z.string().optional(),
  clientType: z.string().optional(),
  industry: z.string().optional(),
  contactPerson: z.string().optional(),
  jobTitle: z.string().optional(),
  email: z.string().email().or(z.literal("")).optional(),
  phone: z.string().optional(),
  website: z.string().optional(),
  address: z.string().optional(),
  country: z.string().optional(),
  city: z.string().optional(),
  taxNumber: z.string().optional(),
  commercialRegistration: z.string().optional(),
  accountManager: z.string().optional(),
  salesRepresentative: z.string().optional(),
  leadSource: z.string().optional(),
  contractStart: z.string().optional(),
  contractEnd: z.string().optional(),
  paymentTermsDays: z.number().int().min(0).max(365).optional(),
  creditLimit: money.optional(),
  preferredPaymentMethod: z.string().optional(),
  notes: z.string().optional(),
});

const projectInput = z.object({
  clientId: z.number().int().positive(),
  serviceId: z.number().int().positive().optional(),
  name: z.string().min(2),
  description: z.string().optional(),
  status: PROJECT_STATUS.optional(),
  projectValue: money.optional(),
  progress: z.number().int().min(0).max(100).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  accountManager: z.string().optional(),
  salesRepresentative: z.string().optional(),
});

const claimInput = z.object({
  projectId: z.number().int().positive(),
  claimDate: dateString.optional(),
  dueDate: dateString,
  description: z.string().min(2),
  amount: money,
  vatRate: z.number().min(0).max(100).optional(),
  status: CLAIM_STATUS.optional(),
  notes: z.string().optional(),
  confirmOverBudget: z.boolean().optional(),
});

const collectionInput = z.object({
  claimId: z.number().int().positive(),
  collectionDate: dateString.optional(),
  amount: z.number().positive(),
  paymentMethod: z.string().optional(),
  referenceNumber: z.string().optional(),
  notes: z.string().optional(),
});

const expenseInput = z.object({
  projectId: z.number().int().positive().nullable().optional(),
  expenseDate: dateString.optional(),
  category: z.string().min(2),
  subcategory: z.string().optional(),
  supplier: z.string().optional(),
  description: z.string().min(2),
  amount: money,
  vatRate: z.number().min(0).max(100).optional(),
  paymentMethod: z.string().optional(),
  referenceNumber: z.string().optional(),
  paid: z.boolean().optional(),
});

const EMPLOYEE_STATUS = z.enum(["active", "on_leave", "terminated"]);

const employeeInput = z.object({
  name: z.string().min(2),
  nameAr: z.string().optional(),
  position: z.string().optional(),
  department: z.string().optional(),
  email: z.string().email().or(z.literal("")).optional(),
  phone: z.string().optional(),
  nationalId: z.string().optional(),
  address: z.string().optional(),
  hireDate: z.string().optional(),
  baseSalary: money.optional(),
  paymentMethod: z.string().optional(),
  bankAccount: z.string().optional(),
  status: EMPLOYEE_STATUS.optional(),
  notes: z.string().optional(),
});

const salaryPaymentInput = z.object({
  employeeId: z.number().int().positive(),
  periodMonth: z.string().regex(/^\d{4}-\d{2}$/, "Use the YYYY-MM format"),
  baseSalary: money.optional(),
  bonuses: z.number().min(0).optional(),
  deductions: z.number().min(0).optional(),
  paymentDate: dateString.optional(),
  paymentMethod: z.string().optional(),
  referenceNumber: z.string().optional(),
  notes: z.string().optional(),
  attachmentUrl: z
    .string()
    .min(1, "Attach a photo of the payslip/receipt")
    .max(8_000_000, "That image is too large — please attach a smaller photo")
    .refine(v => v.startsWith("data:image/"), "The attachment must be an image"),
});

const listFilter = z
  .object({
    search: z.string().optional(),
    status: z.string().optional(),
    clientId: z.number().int().positive().optional(),
    projectId: z.number().int().positive().optional(),
    employeeId: z.number().int().positive().optional(),
    month: z.string().optional(),
    category: z.string().optional(),
    paid: z.boolean().optional(),
  })
  .optional();

export const appRouter = router({
  system: systemRouter,

  auth: router({
    // Never return passwordHash to the client, even for the current user.
    me: publicProcedure.query(opts => {
      const user = opts.ctx.user;
      if (!user) return null;
      const { passwordHash, ...safe } = user;
      return safe;
    }),
    loginOptions: publicProcedure.query(() => db.listLoginOptions()),
    login: publicProcedure
      .input(z.object({ userId: z.number().int().positive(), password: z.string().optional() }))
      .mutation(async ({ input, ctx }) => {
        const user = await db.getUserById(input.userId);
        if (!user) throw new Error("Account not found");
        if (user.passwordHash) {
          if (!input.password || !verifyPassword(input.password, user.passwordHash)) {
            throw new Error("Incorrect password");
          }
        }
        await db.touchLastSignedIn(user.id);
        await issueLocalSession(user.id, ctx.req, ctx.res);
        return { id: user.id, name: user.name, role: user.role };
      }),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      clearLocalSession(ctx.req, ctx.res);
      return { success: true } as const;
    }),
  }),

  /* ------------------------------------------------- master data / settings */
  settings: router({
    // Read broadly available: many forms across roles (Clients, Projects, Employees...)
    // populate their dropdowns from this reference data, regardless of the viewer's role.
    lookups: protectedProcedure
      .input(z.object({ category: z.string().optional() }).optional())
      .query(({ input }) => db.listLookups(input?.category)),
    createLookup: pageProcedure("Settings")
      .input(z.object({ category: z.string().min(2), name: z.string().min(1), nameAr: z.string().optional(), numericValue: z.number().optional() }))
      .mutation(({ input }) => db.createLookup(input)),
    setLookupActive: pageProcedure("Settings")
      .input(z.object({ id: z.number().int().positive(), active: z.boolean() }))
      .mutation(({ input }) => db.setLookupActive(input.id, input.active)),
    deleteLookup: pageProcedure("Settings")
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(({ input }) => db.deleteLookup(input.id)),

    services: protectedProcedure.query(() => db.listServices()),
    createService: pageProcedure("Settings")
      .input(z.object({ name: z.string().min(2), nameAr: z.string().optional(), department: z.string().min(2), revenueType: z.string().optional(), costType: z.string().optional() }))
      .mutation(({ input }) => db.createService(input)),
    updateService: pageProcedure("Settings")
      .input(z.object({ id: z.number().int().positive(), name: z.string().optional(), department: z.string().optional(), revenueType: z.string().optional(), costType: z.string().optional(), active: z.number().int().min(0).max(1).optional() }))
      .mutation(({ input }) => db.updateService(input.id, input)),

    users: pageProcedure("Settings").query(() => db.listUsers()),
    updateUserRole: pageProcedure("Settings")
      .input(z.object({ id: z.number().int().positive(), role: z.enum(["admin", "finance", "account_manager", "sales", "management", "user"]) }))
      .mutation(({ input }) => db.updateUserRole(input.id, input.role)),
    // Granting/revoking access lives on the Employees screen, so it follows that page's permission
    // (Admin + Finance), not the stricter Settings-only one.
    grantEmployeeAccess: pageProcedure("Employees")
      .input(
        z.object({
          employeeId: z.number().int().positive(),
          role: z.enum(["admin", "finance", "account_manager", "sales", "management", "user"]),
          password: z.string().min(4).optional(),
        })
      )
      .mutation(({ input, ctx }) => {
        // Only an existing admin may grant/change someone's role to admin — otherwise a
        // Finance-role user (who also has Employees access) could hand out admin to anyone,
        // including themselves.
        if (input.role === "admin" && ctx.user.role !== "admin") {
          throw new Error("Only an admin can grant the admin role");
        }
        return db.grantEmployeeAccess(input.employeeId, input.role, input.password, actorOf(ctx));
      }),
    revokeAccess: pageProcedure("Employees")
      .input(z.object({ userId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        // A non-admin (e.g. Finance) with Employees access shouldn't be able to lock an admin out.
        if (ctx.user.role !== "admin") {
          const target = await db.getUserById(input.userId);
          if (target?.role === "admin") {
            throw new Error("Only an admin can revoke another admin's access");
          }
        }
        return db.revokeAccess(input.userId, actorOf(ctx));
      }),
    setPassword: adminProcedure
      .input(z.object({ userId: z.number().int().positive(), password: z.string().min(4) }))
      .mutation(({ input, ctx }) => db.setUserPassword(input.userId, input.password, actorOf(ctx))),
    clearPassword: adminProcedure
      .input(z.object({ userId: z.number().int().positive() }))
      .mutation(({ input, ctx }) => db.clearUserPassword(input.userId, actorOf(ctx))),

    auditLogs: pageProcedure("Settings")
      .input(z.object({ limit: z.number().int().positive().max(500).optional() }).optional())
      .query(({ input }) => db.listAuditLogs(input?.limit ?? 200)),

    // Wipes transactional data — require admin specifically, not just anyone with Settings access.
    clearData: adminProcedure.mutation(({ ctx }) => db.resetTransactionalData(actorOf(ctx))),

    reminderDays: pageProcedure("Settings").query(() => db.getReminderDays()),
    setReminderDays: pageProcedure("Settings")
      .input(z.object({ days: z.number().int().min(1).max(60) }))
      .mutation(({ input }) => db.setReminderDays(input.days)),
  }),

  /* ---------------------------------------------------------------- finance */
  finance: router({
    summary: protectedProcedure
      .input(z.object({ from: dateString.optional(), to: dateString.optional() }).optional())
      .query(({ input }) => db.getDashboardSummary(input)),

    clients: pageProcedure("Clients").input(listFilter).query(({ input }) => db.listClients(input)),
    client: pageProcedure("Clients").input(z.object({ id: z.number().int().positive() })).query(({ input }) => db.getClient(input.id)),
    clientStatement: pageProcedure("Clients")
      .input(z.object({ id: z.number().int().positive(), from: dateString.optional(), to: dateString.optional() }))
      .query(({ input }) => db.getClientStatement(input.id, input.from, input.to)),
    createClient: pageProcedure("Clients").input(clientInput).mutation(({ input, ctx }) => db.createClient(input, actorOf(ctx))),
    updateClient: pageProcedure("Clients")
      .input(clientInput.partial().extend({ id: z.number().int().positive() }))
      .mutation(({ input, ctx }) => {
        const { id, ...rest } = input;
        return db.updateClient(id, rest, actorOf(ctx));
      }),
    setClientActive: pageProcedure("Clients")
      .input(z.object({ id: z.number().int().positive(), active: z.boolean() }))
      .mutation(({ input, ctx }) => db.setClientActive(input.id, input.active, actorOf(ctx))),

    projects: pageProcedure("Projects").input(listFilter).query(({ input }) => db.listProjects(input)),
    createProject: pageProcedure("Projects").input(projectInput).mutation(({ input, ctx }) => db.createProject(input, actorOf(ctx))),
    updateProject: pageProcedure("Projects")
      .input(projectInput.partial().extend({ id: z.number().int().positive() }))
      .mutation(({ input, ctx }) => {
        const { id, ...rest } = input;
        return db.updateProject(id, rest, actorOf(ctx));
      }),

    claims: pageProcedure("Claims").input(listFilter).query(({ input }) => db.listClaims(input)),
    createClaim: pageProcedure("Claims").input(claimInput).mutation(({ input, ctx }) => db.createClaim(input, actorOf(ctx))),
    updateClaim: pageProcedure("Claims")
      .input(claimInput.partial().extend({ id: z.number().int().positive() }))
      .mutation(({ input, ctx }) => {
        const { id, projectId, ...rest } = input;
        void projectId;
        return db.updateClaim(id, rest, actorOf(ctx));
      }),
    setClaimStatus: pageProcedure("Claims")
      .input(z.object({ claimCode: z.string().min(1), status: CLAIM_STATUS }))
      .mutation(({ input, ctx }) => db.setClaimStatus(input.claimCode, input.status, actorOf(ctx))),
    approveClaim: pageProcedure("Claims")
      .input(z.object({ claimCode: z.string().min(1) }))
      .mutation(({ input, ctx }) => db.approveClaim(input.claimCode, actorOf(ctx))),
    voidClaim: pageProcedure("Claims")
      .input(z.object({ claimCode: z.string().min(1), reason: z.string().min(2) }))
      .mutation(({ input, ctx }) => db.voidClaim(input.claimCode, input.reason, actorOf(ctx))),

    collections: pageProcedure("Collections").input(listFilter).query(({ input }) => db.listCollections(input)),
    createCollection: pageProcedure("Collections").input(collectionInput).mutation(({ input, ctx }) => db.createCollection(input, actorOf(ctx))),
    voidCollection: pageProcedure("Collections")
      .input(z.object({ id: z.number().int().positive(), reason: z.string().min(2) }))
      .mutation(({ input, ctx }) => db.voidCollection(input.id, input.reason, actorOf(ctx))),

    expenses: pageProcedure("Expenses").input(listFilter).query(({ input }) => db.listExpenses(input)),
    createExpense: pageProcedure("Expenses").input(expenseInput).mutation(({ input, ctx }) => db.createExpense(input, actorOf(ctx))),
    updateExpense: pageProcedure("Expenses")
      .input(expenseInput.partial().extend({ id: z.number().int().positive() }))
      .mutation(({ input, ctx }) => {
        const { id, ...rest } = input;
        return db.updateExpense(id, rest, actorOf(ctx));
      }),
    voidExpense: pageProcedure("Expenses")
      .input(z.object({ id: z.number().int().positive(), reason: z.string().min(2) }))
      .mutation(({ input, ctx }) => db.voidExpense(input.id, input.reason, actorOf(ctx))),
  }),

  /* --------------------------------------------------------- employees / hr */
  hr: router({
    employees: pageProcedure("Employees").input(listFilter).query(({ input }) => db.listEmployees(input)),
    employee: pageProcedure("Employees").input(z.object({ id: z.number().int().positive() })).query(({ input }) => db.getEmployee(input.id)),
    employeeStatement: pageProcedure("Employees")
      .input(z.object({ id: z.number().int().positive(), from: dateString.optional(), to: dateString.optional() }))
      .query(({ input }) => db.getEmployeeStatement(input.id, input.from, input.to)),
    createEmployee: pageProcedure("Employees").input(employeeInput).mutation(({ input, ctx }) => db.createEmployee(input, actorOf(ctx))),
    updateEmployee: pageProcedure("Employees")
      .input(employeeInput.partial().extend({ id: z.number().int().positive() }))
      .mutation(({ input, ctx }) => {
        const { id, ...rest } = input;
        return db.updateEmployee(id, rest, actorOf(ctx));
      }),
    setEmployeeStatus: pageProcedure("Employees")
      .input(z.object({ id: z.number().int().positive(), status: EMPLOYEE_STATUS }))
      .mutation(({ input, ctx }) => db.setEmployeeStatus(input.id, input.status, actorOf(ctx))),

    salaryPayments: pageProcedure("Employees").input(listFilter).query(({ input }) => db.listSalaryPayments(input)),
    createSalaryPayment: pageProcedure("Employees")
      .input(salaryPaymentInput)
      .mutation(({ input, ctx }) => db.createSalaryPayment(input, actorOf(ctx))),
    voidSalaryPayment: pageProcedure("Employees")
      .input(z.object({ id: z.number().int().positive(), reason: z.string().min(2) }))
      .mutation(({ input, ctx }) => db.voidSalaryPayment(input.id, input.reason, actorOf(ctx))),
  }),

  /* --------------------------------------------------------------- reports */
  reports: router({
    trend: pageProcedure("Reports")
      .input(z.object({ months: z.number().int().min(3).max(24).optional() }).optional())
      .query(({ input }) => db.getMonthlyTrend(input?.months ?? 6)),
    revenue: pageProcedure("Reports")
      .input(z.object({ from: dateString.optional(), to: dateString.optional() }).optional())
      .query(({ input }) => db.getRevenueBreakdown(input?.from, input?.to)),
    aging: pageProcedure("Reports").query(() => db.getReceivablesAging()),
    profitability: pageProcedure("Reports").query(() => db.getProfitability()),
    pnl: pageProcedure("Reports")
      .input(z.object({ from: dateString.optional(), to: dateString.optional() }).optional())
      .query(({ input }) => db.getProfitAndLoss(input?.from, input?.to)),
    cashFlow: pageProcedure("Reports")
      .input(z.object({ months: z.number().int().min(3).max(24).optional() }).optional())
      .query(({ input }) => db.getCashFlow(input?.months ?? 6)),
  }),

  /* --------------------------------------------------------- notifications */
  alerts: router({
    list: protectedProcedure.query(() => db.listNotifications()),
    refresh: protectedProcedure.mutation(() => db.refreshAlerts()),
    markRead: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(({ input }) => db.markNotificationRead(input.id)),
    markAllRead: protectedProcedure.mutation(() => db.markAllNotificationsRead()),
  }),
});

export type AppRouter = typeof appRouter;
