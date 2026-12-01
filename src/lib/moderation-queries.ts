import { queryOptions } from "@tanstack/react-query";
import { moderationMembers } from "./moderation.functions";
export const moderationMembersOptions = queryOptions({ queryKey: ["moderation-members"], queryFn: () => moderationMembers(), staleTime: 0 });
