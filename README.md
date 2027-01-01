# Turning Agency - Financial Management System

## Quick Start

**No programming knowledge is required - just three steps:**

1. Download Node.js once on the device from <https://nodejs.org/en/download>. Select the **Windows Installer (.msi)**, open the file, and follow the installation steps.
2. At the top of this page, select **Code** (the green button), then **Download ZIP**, and extract the downloaded archive.
3. Inside the extracted folder, double-click `start-app.bat` on Windows, `start-app.command` on macOS, or `start-app.sh` on Linux. Keep the terminal window open; the system will open automatically in your browser.

More details are provided below.

---

Turning Agency is an internal financial management system built around this workflow:

```text
Client -> Project -> Claim -> Collection
          \-> Expenses -> Reports and Profit
```

All values displayed in the system are calculated from transactions stored in the database. No financial values are hard-coded in the application.

---

## 1. Installation and Running

Only Node.js 22.5 or later is required. There is no need to install MySQL or any additional database server or build tools (Visual Studio or Python). The system uses the built-in `node:sqlite` database included with Node.js, so no native library needs to be compiled.

```bash
pnpm install     # First run only
pnpm dev
```

Then open <http://localhost:3000>.

Or double-click:

- `start-app.bat` on Windows
- `start-app.command` on macOS
- `start-app.sh` on Linux

### Additional Commands

| Command | Description |
|---|---|
| `pnpm dev` | Run in development mode with hot reload |
| `pnpm build` | Build the production version |
| `pnpm start` | Run the production build |
| `pnpm test` | Run tests |
| `pnpm check` | Check TypeScript types |

---

## 2. Database and Data Storage

- All data is stored in a single SQLite file: `data/turning-agency.db`
- Database tables are created automatically on the first run. No migrations or manual database setup are required.
- Data remains available after refreshing the page and after closing and reopening the application.
- For backup, copy the entire `data/` folder.
- To change the database location, update `DATABASE_FILE` in `.env`.

### Demo Data

The first run adds demo clients, projects, and claims so that the screens are not empty.

- To start with an empty database, set `SEED_DEMO=false` in `.env` before the first run.
- To remove the demo or existing transactional data later, open **Settings -> Data -> Clear transactional data**. This removes clients, projects, claims, collections, expenses, and salary payment records while preserving employees, accounts, core configuration, and the audit log.

---

## 3. Login

The application opens with a real login screen:

- On the first run, a single account named **Finance Manager** with the Admin role is available. Select it and choose **Continue as...**. A password is not required initially so the system is not locked during setup.
- You can then set a password for the account from **Settings -> Users & roles -> Set password**.
- For an employee to receive system access, open **Employees -> Grant access**, select a role, and set a password. The employee will then appear on the login screen.
- Each role can access only the screens permitted by the role. This protection is enforced by the server, not only hidden in the interface. Unauthorised requests are rejected by the server.
- Use **Log out** in the sidebar or page header to end the session.

If `VITE_APP_ID` and `OAUTH_SERVER_URL` are configured in `.env`, the system switches to platform-based login instead of the local login screen.

---

## 4. Modules

| Screen | Description |
|---|---|
| **Overview** | Management indicators: revenue, collections, outstanding balances, net profit, six-month trends, project status, and ageing reports |
| **Clients** | Fixed client codes and complete details: Arabic/English names, tax information, payment terms, credit limits, account managers, and client project and claim history |
| **Projects** | Linked to a client and service. The department is selected automatically from the service. Includes value, status, completion percentage, and profitability |
| **Claims** | Multiple claims can belong to a project. VAT is calculated automatically. Lifecycle: Draft -> Submitted -> Approved -> Partially Paid -> Paid |
| **Collections** | Unlimited collections can be recorded against a claim, including payment method and reference. The remaining balance updates immediately |
| **Expenses** | Project-related expenses contribute to profitability, while general operating expenses are also supported. Includes paid and unpaid status |
| **Employees** | Complete employee profiles: position, department, base salary, and contact information. Monthly salary payments support bonuses and deductions. Payments are automatically recorded as **Salaries** expenses and appear in profit-and-loss reports without duplicate entry |
| **Reports** | Revenue analysis by service, client, and department; period filtering by month, three months, six months, year, or all time; ageing reports; project profitability; profit-and-loss statements; and actual and projected cash flow |
| **Settings** | Core configuration, service catalogue, notification settings, users and permissions, audit logs, and data management |

### Client Statement

From **Clients**, select the clock icon beside a client to open the complete client statement:

- Each invoice (claim) and payment is ordered by date with a running balance after every transaction, similar to a bank statement.
- Four summary values: opening balance, invoiced during the period, collected during the period, and closing balance.
- **Next payment due**, including date and amount.
- Period selection: month, three months, six months, year, or all time.
- CSV export.

### Employees and Salaries

The **Employees** screen follows the same overall structure as the client screen:

- Complete employee profiles: Arabic/English name, position, department, email, phone number, national ID, joining date, base salary, payment method, and bank account number.
- A **Pay Salary** action for each employee. Select the month and optionally add bonuses or deductions; the system calculates the net salary automatically.
- **Uploading a receipt or salary statement is mandatory**. A payment cannot be recorded without an image. The maximum file size is 5 MB, and the server rejects missing files or non-image uploads.
- After recording a payment, open the image from **Employees -> View -> Payment history -> Receipt**, or from the clock icon (**Statement**) -> **Receipt** column -> **View**. The receipt opens in an in-app window with a download option.
- The system prevents duplicate salary payments for the same employee and month.
- Each payment is automatically recorded as a **Salaries** expense and included in the profit-and-loss report.
- Each employee has a complete salary statement with period filtering, individual payments, total paid, and monthly average.
- Employees can be marked **On leave** or **Terminated**. Termination date is recorded automatically instead of deleting the employee history.

### Granting Employee Access

The **Access** column in **Employees** provides account management for each employee:

- If an employee has no access, select **Grant**, choose a role (**Admin / Finance / Account Manager / Sales / Management / User**), and set a password.
- If access already exists, the employee's role is shown with actions to change the role, change the password, or revoke access.
- Roles control the screens available to the employee, with enforcement at the server level:
  - **Admin:** Full access
  - **Finance:** All modules except Settings
  - **Account Manager:** Overview, Clients, Projects, Claims, and Reports
  - **Sales / Management:** Overview, Clients, Projects, and Reports, without sensitive financial figures
  - **User:** Overview only
- Only an **Admin** can grant the Admin role to another account or to themselves. A Finance user with access to Employees cannot assign themselves or anyone else the Admin role.

All accounts can also be viewed and managed from **Settings -> Users & roles**:

- **Reset password / Set password:** Set a new password for any account.
- **Remove password:** Remove password protection so the account can sign in without a password, as with the default admin account on the first run.

### Petty Cash and Sundry Expenses

The **Petty cash / Sundries** expense category is available in the Expenses category list. Register petty-cash items with an amount and date like any other expense; they are included automatically in the profit-and-loss calculation.

### Profit and Loss

The **P&L** tab in Reports shows revenue, direct expenses, gross profit, operating expenses (including petty cash and sundries), and net profit or loss for the selected period. It provides one clear figure for the company's profit or loss.

### Payment Notifications

In **Settings -> Notifications**, set how many days before due dates the system should notify you. The default is seven days. The system creates automatic alerts for upcoming or overdue client payments and displays them through the bell icon in the header.

---

## 5. Built-in Automation

- Claims automatically become **Partially Paid** or **Paid** based on their linked collections.
- Claims automatically become **Overdue** after the due date if a balance remains.
- Notifications are generated for claims awaiting approval, claims due within seven days, and overdue claims. They appear through the bell icon in the header.
- Notifications are refreshed at startup and every 30 minutes.
- Financial records are never permanently deleted. Use **Void/Archive**, with the reason recorded in the audit log.
- Every creation, modification, approval, and cancellation is recorded in the **Audit Log** with the user and timestamp.

---

## 6. Project Structure

```text
drizzle/schema.ts      SQLite table definitions (Drizzle ORM)
server/database.ts     Database connection and automatic table creation
server/db.ts           Database queries and financial calculations
server/seed.ts         Core and demo data
server/routers.ts      tRPC API
client/src/pages/      Application screens (Overview and modules)
client/src/lib/format  Formatting and CSV export
data/                  SQLite database file (back up this folder)
```

---

## 7. Currency

The default currency is **EGP**. To change it, add the following to `.env`:

```text
VITE_CURRENCY=USD
```
