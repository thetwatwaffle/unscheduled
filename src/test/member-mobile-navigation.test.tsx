import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemberMobileNavigation } from "@/components/member-mobile-navigation";

afterEach(cleanup);

async function openMenu(showAccountSettings: boolean, showVendorApplication: boolean) {
  const root = createRootRoute({ component: Outlet });
  const vault = createRoute({ getParentRoute: () => root, path: "vault", component: () => <MemberMobileNavigation onSignOut={vi.fn()} canAccess={() => true} showAccountSettings={showAccountSettings} showVendorApplication={showVendorApplication} /> });
  const application = createRoute({ getParentRoute: () => root, path: "vendor-apply", component: () => <h1>Vendor application</h1> });
  const router = createRouter({ routeTree: root.addChildren([vault, application]), history: createMemoryHistory({ initialEntries: ["/vault"] }) });
  render(<RouterProvider router={router} />);
  fireEvent.click(await screen.findByRole("button", { name: "More" }));
  return router;
}

describe("member More menu navigation", () => {
  it("opens the vendor application from More for a non-vendor member", async () => {
    await openMenu(false, true);
    fireEvent.click(await screen.findByRole("link", { name: "Apply for Vendor Account" }));
    expect(await screen.findByRole("heading", { name: "Vendor application" })).toBeVisible();
  });

  it("does not offer an application to an existing member vendor", async () => {
    await openMenu(false, false);
    await screen.findByRole("heading", { name: "Your TRS" });
    expect(screen.queryByRole("link", { name: "Apply for Vendor Account" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Account settings" })).toBeNull();
  });

  it("keeps staff account settings in More", async () => {
    await openMenu(true, false);
    expect(await screen.findByRole("link", { name: "Account settings" })).toHaveAttribute("href", "/account");
  });
});
