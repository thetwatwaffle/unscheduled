import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("matches the contact page for /contact", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/contact");

    expect(matches.at(-1)?.routeId).toBe("/contact");
  });
  it("matches the agreement page for /terms", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/terms").at(-1)?.routeId).toBe("/terms");
  });
  it("keeps member contact inside the authenticated area at /support", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/support").at(-1)?.routeId).toBe("/_authenticated/support");
  });
  it("matches the member hub for /vault", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/vault").at(-1)?.routeId).toBe("/_authenticated/vault");
  });
  it("matches buyer and admin order pages inside the authenticated area", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/orders").at(-1)?.routeId).toBe("/_authenticated/orders");
    expect(router.matchRoutes("/orders/00000000-0000-4000-8000-000000000000").at(-1)?.routeId).toBe("/_authenticated/orders_/$orderId");
    expect(router.matchRoutes("/admin/orders").at(-1)?.routeId).toBe("/_authenticated/admin/orders");
    expect(router.matchRoutes("/admin/shipping").at(-1)?.routeId).toBe("/_authenticated/admin/shipping");
  });
  it("matches the separate market category manager", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/admin/market-categories").at(-1)?.routeId).toBe("/_authenticated/admin/market-categories");
  });
});
