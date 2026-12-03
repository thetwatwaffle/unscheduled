// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { clampUnit, elementSelector, isPublicContentPath, markAnchorText } from "@/lib/site-content";

describe("site-wide editable content", () => {
  it.each(["/", "/apply", "/contact", "/terms", "/policies", "/auth"])("allows anonymous wording reads for %s", (path) => {
    expect(isPublicContentPath(path)).toBe(true);
  });

  it.each(["/vault", "/market", "/admin/content", "/orders", "/messages"])("does not expose member wording for %s", (path) => {
    expect(isPublicContentPath(path)).toBe(false);
  });
});

describe("page placement marks", () => {
  it("uses a unique element ID when available", () => {
    document.body.innerHTML = '<main><h2 id="mission">Our mission</h2></main>';
    const element = document.querySelector("h2");
    expect(element).not.toBeNull();
    expect(elementSelector(element!)).toBe("#mission");
    expect(markAnchorText(element!)).toBe("Our mission");
  });

  it("records a deterministic nested element path without an ID", () => {
    document.body.innerHTML = "<main><section><p>First</p><p>Second</p></section></main>";
    const element = document.querySelectorAll("p")[1];
    expect(element).toBeDefined();
    const selector = elementSelector(element!);
    expect(selector).toContain("p:nth-of-type(2)");
    expect(document.querySelector(selector)).toBe(element);
    expect(markAnchorText(element!)).toBe("Second");
  });

  it("keeps relative mark coordinates inside the selected element", () => {
    expect(clampUnit(-0.5)).toBe(0);
    expect(clampUnit(0.25)).toBe(0.25);
    expect(clampUnit(2)).toBe(1);
    expect(clampUnit(Number.NaN)).toBe(0);
  });
});
