import { queryOptions } from "@tanstack/react-query";
import { getLocationMatchAlerts, getLocationMatchOverview } from "./location-failsafe.functions";

export const LOCATION_ALERT_POLL_MS = 15_000;
export const locationMatchAlertsOptions = queryOptions({ queryKey: ["location-match-alerts"], queryFn: () => getLocationMatchAlerts(), staleTime: 0, refetchInterval: LOCATION_ALERT_POLL_MS });
export const locationMatchOverviewOptions = queryOptions({ queryKey: ["location-match-overview"], queryFn: () => getLocationMatchOverview(), staleTime: 0, refetchInterval: LOCATION_ALERT_POLL_MS });
