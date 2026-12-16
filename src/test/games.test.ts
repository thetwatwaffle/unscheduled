import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { gameCatalog } from "@/games/catalog";
import { isMemberRoute } from "@/route-splitting";
import { routeTree } from "@/routeTree.gen";

function routeIdFor(path: string) {
  const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
  return router.matchRoutes(path).at(-1)?.routeId ?? "";
}

describe("Games area", () => {
  it("keeps the Games page behind member sign-in", () => {
    expect(routeIdFor("/games")).toBe("/_authenticated/games/");
    expect(isMemberRoute(routeIdFor("/games"))).toBe(true);
  });

  it("keeps Top scores behind member sign-in", () => {
    expect(routeIdFor("/games/top-scores")).toBe("/_authenticated/games/top-scores");
    expect(isMemberRoute(routeIdFor("/games/top-scores"))).toBe(true);
  });

  it("lists Waffle Dash first and opens it inside TRS Hub", () => {
    expect(gameCatalog[0].title).toBe("Waffle Dash");
    expect(gameCatalog[0].to).toBe("/games/waffle-dash");
  });

  it.each(gameCatalog.map((game) => [game.title, game.to] as const))("opens %s on an internal page behind member sign-in", (_title, to) => {
    expect(to.startsWith("/games/")).toBe(true);
    expect(routeIdFor(to)).toBe(`/_authenticated${to}`);
    expect(isMemberRoute(routeIdFor(to))).toBe(true);
  });
});
