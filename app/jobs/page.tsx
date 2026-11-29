import { connection } from "next/server";

import Dashboard from "@/components/jobs/Dashboard";
import { jobsConfig } from "@/lib/jobs/config";
import { dashboardData } from "@/lib/jobs/view";

/** The "Search now" server action runs here and can take a few minutes. */
export const maxDuration = 300;

export default async function JobsPage() {
  await connection();
  return (
    <Dashboard
      initial={await dashboardData()}
      settings={{
        minSalary: jobsConfig.minSalary,
        defaultSalary: jobsConfig.defaultSalary,
        searches: jobsConfig.searches,
        sources: jobsConfig.sources,
        aiEnabled: jobsConfig.ai.enabled,
        jsearchLimit: jobsConfig.jsearch.apiKey
          ? jobsConfig.jsearch.dailyLimit
          : null,
      }}
    />
  );
}
