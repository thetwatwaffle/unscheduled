import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { HistoryBackButton } from "@/components/history-back-button";

function Page({ title }: { title: string }) {
  return <><HistoryBackButton /><h1>{title}</h1></>;
}

async function renderBackAtMarket(initialEntries: string[], initialIndex: number) {
  const root = createRootRoute();
  const vault = createRoute({ getParentRoute: () => root, path: "/vault", component: () => <Page title="Vault" /> });
  const market = createRoute({ getParentRoute: () => root, path: "/market", component: () => <Page title="Market" /> });
  const router = createRouter({
    routeTree: root.addChildren([vault, market]),
    history: createMemoryHistory({ initialEntries, initialIndex }),
  });
  await act(() => router.load());
  render(<RouterProvider router={router} />);
  await screen.findByRole("heading", { name: "Market" });
  return router;
}

describe("HistoryBackButton", () => {
  it("uses the Vault when a direct visit has no previous history entry", async () => {
    const router = await renderBackAtMarket(["/market"], 0);
    const back = screen.getByRole("link", { name: "Back" });
    expect(back).toHaveAttribute("href", "/vault");
    fireEvent.click(back);
    await waitFor(() => expect(router.state.location.pathname).toBe("/vault"));
  });

  it("returns to the previous page when history is available", async () => {
    const router = await renderBackAtMarket(["/vault", "/market"], 1);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/vault"));
  });
});
