import { act, cleanup, render, screen } from "@testing-library/react";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, lazyRouteComponent, Outlet, RouterProvider } from "@tanstack/react-router";
import { afterEach, describe, expect, it } from "vitest";
import { MemberRouteLoading } from "@/components/member-route-loading";

afterEach(cleanup);

describe("member route loading", () => {
  it("shows the minimal fallback until a member page import resolves", async () => {
    let finish!: (module: { default: () => React.JSX.Element }) => void;
    const pageModule = new Promise<{ default: () => React.JSX.Element }>((resolve) => { finish = resolve; });
    const root = createRootRoute({ component: Outlet });
    const member = createRoute({ getParentRoute: () => root, id: "_authenticated", component: Outlet });
    const chat = createRoute({ getParentRoute: () => member, path: "chat", component: lazyRouteComponent(() => pageModule) });
    const router = createRouter({ routeTree: root.addChildren([member.addChildren([chat])]), history: createMemoryHistory({ initialEntries: ["/chat"] }), defaultPendingComponent: MemberRouteLoading, defaultPendingMs: 0, defaultPendingMinMs: 0 });
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole("status")).toHaveTextContent("Loading…");
    await act(async () => { finish({ default: () => <h1>Member chat</h1> }); });
    expect(await screen.findByRole("heading", { name: "Member chat" })).toBeVisible();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("does not add the member loading status to a pending public page", async () => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => { finish = resolve; });
    const root = createRootRoute({ component: Outlet });
    const publicPage = createRoute({ getParentRoute: () => root, path: "contact", loader: () => pending, component: () => <h1>Public contact</h1> });
    const router = createRouter({ routeTree: root.addChildren([publicPage]), history: createMemoryHistory({ initialEntries: ["/contact"] }), defaultPendingComponent: MemberRouteLoading, defaultPendingMs: 0, defaultPendingMinMs: 0 });
    render(<RouterProvider router={router} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByRole("status")).toBeNull();
    await act(async () => { finish(); });
    expect(await screen.findByRole("heading", { name: "Public contact" })).toBeVisible();
  });
});