# Turning Agency Financial Management System

A web application for managing an agency's financial operations, from client projects and billing through expense tracking and financial reporting.

## Overview

The system connects clients, projects, claims, collections, and expenses in one workflow. Dashboards and reports are calculated from stored transaction data.

## Key Features

- **Client and project management** with project status, progress, and profitability tracking.
- **Billing and collections** with claim lifecycles, partial payments, balances, and overdue tracking.
- **Expense and payroll management**, including project costs and employee salary payments.
- **Financial reporting** for revenue, outstanding balances, project profitability, profit and loss, and cash flow.
- **Access control and audit history** with role-based permissions and a record of key actions.

## Technology

React, TypeScript, Vite, Tailwind CSS, Node.js, Express, tRPC, Drizzle ORM, and SQLite.

## Getting Started

Requirements: Node.js 22.5 or later and pnpm.

```bash
cd turning-agency-financial-system-final
pnpm install
pnpm dev
```

Open <http://localhost:3000>. Local development uses SQLite and can run with demo data. See [`AUTO_START.md`](turning-agency-financial-system-final/AUTO_START.md) for launcher instructions and [`turning-agency-financial-system-final/.env.example`](turning-agency-financial-system-final/.env.example) for configuration options.

## Quality Checks

Run these from `turning-agency-financial-system-final/`:

```bash
pnpm check
pnpm test
pnpm build
```
