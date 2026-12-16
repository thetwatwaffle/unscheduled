import { createFileRoute } from "@tanstack/react-router";
import { ProjectUnscheduledPage } from "@/components/games/project-unscheduled/ProjectUnscheduledPage";

// TEMPORARY sign-in-free harness for automated checks. Must be deleted before committing.
export const Route = createFileRoute("/tmp-pu-harness")({ ssr: false, component: ProjectUnscheduledPage });
