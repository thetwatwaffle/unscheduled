import { describe, expect, it } from "vitest";
import {
  addPlayer,
  advanceTurn,
  canStart,
  checkName,
  emptyParty,
  formatTime,
  movePlayer,
  parseParty,
  rankings,
  recordRun,
  removePlayer,
  startParty,
  withMemberPlayer,
  type Party,
} from "@/games/waffle-dash/party";

const partyOf = (...names: string[]): Party =>
  names.reduce((p, n, i) => addPlayer(p, `id${i}`, n), emptyParty());

describe("party setup", () => {
  it("starts with the full TRS username without a separate name entry", () => {
    const member = { id: "member-1", name: "HURRICANESMOKEZ-TRS" };
    const p = withMemberPlayer(emptyParty(), member);
    expect(p.players).toEqual([member]);
    expect(canStart(p)).toBe(true);
    expect(startParty(p).phase).toBe("handoff");
    expect(withMemberPlayer(parseParty(JSON.stringify(p)), member).players).toEqual([member]);
  });

  it("updates the member username without losing a saved result or adding a second player", () => {
    const member = { id: "member-1", name: "OldName" };
    const saved = recordRun(startParty(withMemberPlayer(emptyParty(), member)), member.id, 40000);
    const updated = withMemberPlayer(saved, { ...member, name: "NewName" });
    expect(updated.players).toEqual([{ id: member.id, name: "NewName" }]);
    expect(updated.results[member.id]?.timeMs).toBe(40000);
    expect(updated.phase).toBe("handoff");
  });
  it("needs at least 1 player and allows at most 12", () => {
    expect(canStart(emptyParty())).toBe(false);
    expect(canStart(partyOf("Ana"))).toBe(true);
    expect(canStart(partyOf("Ana", "Bo"))).toBe(true);
    const twelve = partyOf(...Array.from({ length: 12 }, (_, i) => `P${i}`));
    expect(twelve.players).toHaveLength(12);
    expect(canStart(twelve)).toBe(true);
    expect(checkName(twelve, "Extra").ok).toBe(false);
    expect(addPlayer(twelve, "x", "Extra").players).toHaveLength(12);
  });

  it("rejects blank and duplicate names", () => {
    const p = partyOf("Ana");
    expect(checkName(p, "   ").ok).toBe(false);
    expect(checkName(p, "ana").ok).toBe(false);
    expect(checkName(p, " Bo ")).toEqual({ ok: true, name: "Bo" });
  });

  it("reorders and removes players", () => {
    let p = partyOf("Ana", "Bo", "Cy");
    p = movePlayer(p, "id2", -1);
    expect(p.players.map((x) => x.name)).toEqual(["Ana", "Cy", "Bo"]);
    p = removePlayer(p, "id0");
    expect(p.players.map((x) => x.name)).toEqual(["Cy", "Bo"]);
  });
});

describe("turns and podium", () => {
  it("lets a single player race straight to the podium", () => {
    let p = startParty(partyOf("Ana"));
    expect(p.phase).toBe("handoff");
    expect(p.turn).toBe(0);
    p = advanceTurn(recordRun(p, "id0", 40000));
    expect(p.phase).toBe("podium");
    expect(rankings(p).map((r) => [r.rank, r.player.name])).toEqual([[1, "Ana"]]);
    expect(parseParty(JSON.stringify(p))).toEqual(p);
  });

  it("takes players one by one, then shows the podium", () => {
    let p = startParty(partyOf("Ana", "Bo"));
    expect(p.phase).toBe("handoff");
    expect(p.turn).toBe(0);
    p = advanceTurn(recordRun(p, "id0", 40000));
    expect(p.turn).toBe(1);
    expect(p.phase).toBe("handoff");
    p = advanceTurn(recordRun(p, "id1", 39000));
    expect(p.phase).toBe("podium");
  });

  it("ranks strictly by fastest time, lower is better", () => {
    let p = startParty(partyOf("Ana", "Bo", "Cy", "Di"));
    p = recordRun(p, "id0", 41500);
    p = recordRun(p, "id1", 38200);
    p = recordRun(p, "id2", 45010);
    p = recordRun(p, "id3", 39999);
    expect(rankings(p).map((r) => [r.rank, r.player.name])).toEqual([
      [1, "Bo"],
      [2, "Di"],
      [3, "Ana"],
      [4, "Cy"],
    ]);
  });

  it("breaks ties by the earlier completed run", () => {
    let p = startParty(partyOf("Ana", "Bo", "Cy"));
    p = recordRun(p, "id2", 40000);
    p = recordRun(p, "id0", 40000);
    p = recordRun(p, "id1", 40000);
    expect(rankings(p).map((r) => r.player.name)).toEqual(["Cy", "Ana", "Bo"]);
  });

  it("keeps only a player's best run", () => {
    let p = startParty(partyOf("Ana", "Bo"));
    p = recordRun(p, "id0", 40000);
    p = recordRun(p, "id0", 43000);
    expect(p.results["id0"]?.timeMs).toBe(40000);
    p = recordRun(p, "id0", 37123);
    expect(p.results["id0"]?.timeMs).toBe(37123);
  });
});

describe("persistence and formatting", () => {
  it("survives a save and reload", () => {
    let p = startParty(partyOf("Ana", "Bo"));
    p = advanceTurn(recordRun(p, "id0", 40123));
    expect(parseParty(JSON.stringify(p))).toEqual(p);
  });

  it("falls back to an empty party on bad data", () => {
    expect(parseParty("not json")).toEqual(emptyParty());
    expect(parseParty(null)).toEqual(emptyParty());
  });

  it("shows exact elapsed time", () => {
    expect(formatTime(41237)).toBe("41.237s");
    expect(formatTime(62005)).toBe("1:02.005");
  });
});
