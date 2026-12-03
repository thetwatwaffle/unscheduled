import { describe, expect, it } from "vitest";
import { allRulesAcknowledged, isRuleAcknowledged, memberAgreementRules, type RuleAck } from "@/lib/member-agreement";

describe("member agreement", () => {
  it("accepts a checkmark", () => expect(isRuleAcknowledged({ method: "check", checked: true }, "TheTwatWaffler")).toBe(true));
  it("accepts the first 5 username characters, case-insensitive", () => expect(isRuleAcknowledged({ method: "initials", initials: "thetw" }, "TheTwatWaffler")).toBe(true));
  it("rejects wrong characters", () => expect(isRuleAcknowledged({ method: "initials", initials: "TheTx" }, "TheTwatWaffler")).toBe(false));
  it("uses the whole name when shorter than 5", () => expect(isRuleAcknowledged({ method: "initials", initials: "TRS" }, "TRS")).toBe(true));
  it("requires every rule", () => {
    const acks: Record<string, RuleAck> = Object.fromEntries(memberAgreementRules.map((r) => [r.id, { method: "check", checked: true } as RuleAck]));
    expect(allRulesAcknowledged(acks, "abc")).toBe(true);
    delete acks[memberAgreementRules[0]!.id];
    expect(allRulesAcknowledged(acks, "abc")).toBe(false);
  });
});
