import { describe, expect, it } from "vitest";
import { vendorApplicationSchema } from "@/lib/vendor-application-schema";
import { vaultSectionTools } from "@/lib/vault-tools";
import { stripPngMetadata } from "@/lib/vendor-evidence";

const input = { requestId: "00000000-0000-4000-8000-000000000001", evidence: ["YWJj"], answers: {
  hasStoreName: "Yes", storeName: "Test Store", hasProfilePicture: "Yes", previousSales: "Yes", approximateSales: 20,
  products: "Test products", salesHistory: "Prior reviews", paymentMethods: ["XMR"], otherPaymentMethod: "",
  shipping: "Domestic", handlingTime: "Two days", disputes: "Review evidence", safety: "Redact customer details", redacted: true,
} };
describe("vendor applications", () => {
  it("requires 1–5 screenshots", () => {
    expect(vendorApplicationSchema.safeParse({ ...input, evidence: [] }).success).toBe(false);
    expect(vendorApplicationSchema.safeParse(input).success).toBe(true);
    expect(vendorApplicationSchema.safeParse({ ...input, evidence: Array(5).fill("YWJj") }).success).toBe(true);
    expect(vendorApplicationSchema.safeParse({ ...input, evidence: Array(6).fill("YWJj") }).success).toBe(false);
  });
  it("requires confirmation that evidence is redacted", () => {
    expect(vendorApplicationSchema.safeParse({ ...input, answers: { ...input.answers, redacted: false } }).success).toBe(false);
  });
  it("requires a payment method", () => {
    expect(vendorApplicationSchema.safeParse({ ...input, answers: { ...input.answers, paymentMethods: [] } }).success).toBe(false);
  });
  it("only places Applications in admin tools", () => {
    expect(vaultSectionTools.admin).toContain("applications");
    expect(vaultSectionTools.mod).not.toContain("applications");
    expect(vaultSectionTools.staff).not.toContain("applications");
  });
  it("rejects disguised non-image uploads", () => { expect(() => stripPngMetadata(new TextEncoder().encode("not an image"))).toThrow(); });
  it("strips EXIF and text chunks from sales evidence", () => {
    const chunk = (type: string, data: Uint8Array) => {
      const result = new Uint8Array(data.length + 12);
      new DataView(result.buffer).setUint32(0, data.length);
      result.set(new TextEncoder().encode(type), 4); result.set(data, 8);
      return result;
    };
    const header = new Uint8Array(13); const dimensions = new DataView(header.buffer);
    dimensions.setUint32(0, 500); dimensions.setUint32(4, 300);
    const pieces = [new Uint8Array([137,80,78,71,13,10,26,10]), chunk("IHDR", header), chunk("eXIf", new TextEncoder().encode("GPS secret")), chunk("tEXt", new TextEncoder().encode("private note")), chunk("IDAT", new Uint8Array([1])), chunk("IEND", new Uint8Array())];
    const bytes = new Uint8Array(pieces.reduce((n, p) => n + p.length, 0));
    let offset = 0; for (const piece of pieces) { bytes.set(piece, offset); offset += piece.length; }
    const clean = stripPngMetadata(bytes); const text = new TextDecoder().decode(clean);
    expect(text).not.toContain("GPS secret"); expect(text).not.toContain("private note");
    expect(text).toContain("IDAT"); expect(clean.length).toBeLessThan(bytes.length);
  });
});