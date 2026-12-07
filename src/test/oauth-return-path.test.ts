import { describe, expect, it } from "vitest";
import { oauthReturnPath } from "@/lib/oauth-return-path";

describe("oauthReturnPath", () => {
  it("keeps the connection approval page with its request id", () => {
    expect(oauthReturnPath("/.lovable/oauth/consent?authorization_id=abc")).toBe("/.lovable/oauth/consent?authorization_id=abc");
  });
  it("refuses to send a member to another website after sign-in", () => {
    for (const bad of ["https://evil.example/x", "//evil.example", "/\\evil.example/", "/a\nb", undefined, 5, ""]) expect(oauthReturnPath(bad)).toBe("/");
  });
});
