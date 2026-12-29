import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LANDING_VISIT_RETENTION_DAYS, landingDetailsLine, landingVisitSchema } from "@/lib/landing-visits";

const dir = "drizzle/migrations";
const sql = readFileSync(`${dir}/${readdirSync(dir).find((f) => f.endsWith("_landing_visits.sql"))}`, "utf8");
const latest = readFileSync(`${dir}/${readdirSync(dir).filter((f) => f.includes("_landing_visits")).sort().at(-1)}`, "utf8");

describe("landing page visits", () => {
  it("accepts ordinary device details and refuses anything extra or oversized", () => {
    expect(landingVisitSchema.safeParse({ screen: "1080x2400", pixelRatio: 2.75, touchPoints: 5, timeZone: "America/New_York" }).success).toBe(true);
    expect(landingVisitSchema.safeParse({}).success).toBe(true);
    expect(landingVisitSchema.safeParse({ ip: "1.2.3.4" }).success).toBe(false);
    expect(landingVisitSchema.safeParse({ platform: "x".repeat(41) }).success).toBe(false);
  });

  it("describes a record in one line and skips broken saved details", () => {
    expect(landingDetailsLine({ screen: "1080x2400", pixelRatio: 3, touchPoints: 5, timeZone: "America/New_York" })).toBe("Screen 1080x2400 @3x · Touch screen · Time zone America/New_York");
    expect(landingDetailsLine({ screen: 5 })).toBe("");
  });

  it("keeps the records private, written only by the website, and deleted after the retention time", () => {
    expect(sql).toContain("REVOKE ALL ON public.landing_visits FROM anon, authenticated");
    expect(sql).toContain("USING ((SELECT public.can_review_login_security()))");
    expect(sql).not.toMatch(/GRANT (INSERT|UPDATE|DELETE|ALL)[^;]*landing_visits TO (anon|authenticated)/);
    expect(sql).toContain("REVOKE EXECUTE ON FUNCTION public.record_landing_visit(inet, text, text, jsonb) FROM public, anon, authenticated");
    expect(LANDING_VISIT_RETENTION_DAYS).toBe(30);
    expect(latest).toContain(`interval '${LANDING_VISIT_RETENTION_DAYS} days'`);
    expect(latest).toContain("REVOKE EXECUTE ON FUNCTION public.record_landing_visit(inet, text, text, jsonb) FROM public, anon, authenticated");
    expect(readFileSync("src/routes/terms.tsx", "utf8")).toContain(`deleted after ${LANDING_VISIT_RETENTION_DAYS} days`);
  });
});
