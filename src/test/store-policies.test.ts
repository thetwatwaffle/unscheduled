import { describe, expect, it } from "vitest";
import { harmStatusAfterSave } from "@/lib/store-policies";

describe("harm reduction status", () => {
  it("publishes only with safe use and emergency answers", () => {
    expect(harmStatusAfterSave({ safe_use: "Start low", emergency: "Call 911" }, false, null)).toBe("completed");
    expect(harmStatusAfterSave({ safe_use: "Start low" }, false, null)).toBe("missing");
  });
  it("sends 'doesn't apply' to admin review and keeps an approval", () => {
    expect(harmStatusAfterSave({}, true, "exemption_denied")).toBe("exemption_pending");
    expect(harmStatusAfterSave({}, true, "exempt")).toBe("exempt");
  });
});
