import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { recordLandingVisit } from "@/lib/landing-visits.functions";
import type { LandingVisitDetails } from "@/lib/landing-visits";

const KEY = "trs-landing-visit:v1";

function deviceDetails(): LandingVisitDetails {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const details: LandingVisitDetails = {
    screen: `${screen.width}x${screen.height}`.slice(0, 20),
    window: `${window.innerWidth}x${window.innerHeight}`.slice(0, 20),
    language: (nav.language ?? "").slice(0, 35),
    languages: (nav.languages ?? []).join(", ").slice(0, 120),
    platform: (nav.platform ?? "").slice(0, 40),
  };
  const ratio = Math.round((window.devicePixelRatio || 0) * 100) / 100;
  if (ratio > 0 && ratio <= 20) details.pixelRatio = ratio;
  if (Number.isInteger(screen.colorDepth) && screen.colorDepth >= 0 && screen.colorDepth <= 128) details.colorDepth = screen.colorDepth;
  if (Number.isInteger(nav.maxTouchPoints) && nav.maxTouchPoints >= 0 && nav.maxTouchPoints <= 100) details.touchPoints = nav.maxTouchPoints;
  if (Number.isInteger(nav.hardwareConcurrency) && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 1024) details.cores = nav.hardwareConcurrency;
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory > 0 && nav.deviceMemory <= 4096) details.memoryGb = nav.deviceMemory;
  try { details.timeZone = (Intl.DateTimeFormat().resolvedOptions().timeZone ?? "").slice(0, 60); } catch { /* not reported */ }
  try { if (document.referrer) details.referrer = new URL(document.referrer).hostname.slice(0, 200); } catch { /* not a web address */ }
  return details;
}

/** Reports one landing-page visit per browser tab. Shows nothing, and a failure never affects the page. */
export function LandingVisitBeacon() {
  const record = useServerFn(recordLandingVisit);
  useEffect(() => {
    try { if (sessionStorage.getItem(KEY)) return; sessionStorage.setItem(KEY, "1"); } catch { /* storage blocked: still report */ }
    try { void record({ data: deviceDetails() }).catch(() => undefined); } catch { /* ignore */ }
  }, [record]);
  return null;
}
