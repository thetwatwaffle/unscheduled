import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/chat-files", () => ({ useChatFile: () => null }));

import { MemberBadges } from "@/components/member-badges";
import { shownBadgesOptions } from "@/lib/badge-queries";

describe("badges beside a name", () => {
  it("shows just the badge's name in a small pop-up when a badge is tapped, without following a link around it", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    client.setQueryData(shownBadgesOptions.queryKey, { "member-1": [{ id: "b1", name: "Breakfast Table 3rd Place", description: "Holds 3rd place.", image_path: null }] });
    const followed = vi.fn();
    render(<QueryClientProvider client={client}><a href="/somewhere" onClick={followed}>Waffler<MemberBadges userId="member-1" /></a></QueryClientProvider>);
    expect(screen.queryByTestId("badge-name")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Breakfast Table 3rd Place badge, show its name" }));
    expect((await screen.findByTestId("badge-name")).textContent).toBe("Breakfast Table 3rd Place");
    expect(followed).not.toHaveBeenCalled();
  });
});
