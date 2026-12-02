import { queryOptions } from "@tanstack/react-query";
import { getVendorApplications } from "./vendor-applications.functions";

export const vendorApplicationsOptions = queryOptions({ queryKey: ["vendor-applications"], queryFn: () => getVendorApplications(), staleTime: 0, refetchInterval: 240000 });