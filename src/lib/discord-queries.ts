import { queryOptions } from "@tanstack/react-query";
import { getDiscordAdminStatus } from "./discord.functions";

export const discordAdminOptions = queryOptions({
  queryKey: ["discord-admin"],
  queryFn: () => getDiscordAdminStatus(),
  staleTime: 60_000,
  retry: false,
});