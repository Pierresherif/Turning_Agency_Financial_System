import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { canAccessPage, type PageName } from "../permissions";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

export const router = t.router;
export const publicProcedure = t.procedure;

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser);

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== 'admin') {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);

/**
 * A protected procedure that also checks the user's role can see the given
 * page/module — this is the real enforcement behind the sidebar's role-based
 * visibility. The client hiding a nav item is just a convenience; this is
 * what actually stops the request.
 */
export function pageProcedure(page: PageName) {
  return protectedProcedure.use(async opts => {
    const { ctx, next } = opts;
    if (!canAccessPage(ctx.user.role, page)) {
      throw new TRPCError({ code: "FORBIDDEN", message: `Your role does not have access to ${page}` });
    }
    return next({ ctx });
  });
}
