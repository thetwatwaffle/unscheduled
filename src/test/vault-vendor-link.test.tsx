import type { ComponentType, ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ isVendor: false }));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => <a href={to} {...props}>{children}</a>,
}));
vi.mock("@tanstack/react-query", () => ({
  useSuspenseQuery: (options: { queryKey: readonly unknown[] }) => ({ data: options.queryKey[0] === "test-account" ? {
    level: "member", isAdmin: false, canGenerateInvites: false, vendorInviteAccess: false,
    profile: { display_name: "Test member" },
  } : state.isVendor ? { id: "test-store" } : null }),
  useQuery: () => ({ data: undefined }),
}));
vi.mock("@/lib/account-queries", () => ({ myAccountOptions: { queryKey: ["test-account"] } }));
vi.mock("@/lib/market-queries", () => ({ myStoreOptions: { queryKey: ["test-store"] } }));
vi.mock("@/lib/referrals", () => ({ referralStoresOptions: { queryKey: ["test-referral-stores"] }, showReferralButton: () => false }));
vi.mock("@/lib/view-as", () => ({ viewAsStatusOptions: { queryKey: ["test-view-as"] } }));
vi.mock("@/components/account-frame", () => ({ AccountFrame: ({ children }: { children: ReactNode }) => <>{children}</> }));

import { Route } from "@/routes/_authenticated/vault";

const VaultPage = Route.options.component as ComponentType;
afterEach(() => { cleanup(); state.isVendor = false; });

describe("Vault vendor application entry", () => {
  it("offers a non-vendor member the application outside the mobile-only menu", () => {
    render(<VaultPage />);
    expect(screen.getByRole("navigation", { name: "Vault" })).toContainElement(
      screen.getByRole("link", { name: /Apply for Vendor Account/ }),
    );
    expect(screen.getByRole("link", { name: /Apply for Vendor Account/ })).toHaveAttribute("href", "/vendor-apply");
  });

  it("keeps the application hidden for an existing member vendor", () => {
    state.isVendor = true;
    render(<VaultPage />);
    expect(screen.queryByRole("link", { name: /Apply for Vendor Account/ })).toBeNull();
    expect(screen.getByRole("link", { name: /My Store/ })).toHaveAttribute("href", "/vendor");
  });
});