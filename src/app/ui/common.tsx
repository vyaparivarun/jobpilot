"use client";

import * as React from "react";
import { api } from "./api";
import type { Filter, Notify, Search } from "./types";

export const STAGE_LABEL: Record<string, string> = {
  profile: "Reading your resume",
  plan: "Planning queries",
  fetch: "Collecting jobs from job boards",
  rank: "Scoring matches",
  tailor: "Drafting tailored resumes",
  finalize: "Wrapping up",
  done: "Done",
};
const STAGE_ORDER = ["profile", "plan", "fetch", "rank", "tailor", "finalize"];

export function stageProgress(x: Search) {
  const i = Math.max(0, STAGE_ORDER.indexOf(x.stage ?? "profile"));
  if (x.stage === "fetch" && x.stats.requests) return (2 + Math.min(1, (x.stats.fetchedRequests ?? 0) / x.stats.requests)) / STAGE_ORDER.length;
  return Math.max(0.04, i / STAGE_ORDER.length);
}

const JOB_TYPE = { "full-time": "Full-time", "part-time": "Part-time", contract: "Contract", internship: "Internship" } as const;
const SENIORITY = { entry: "Entry level", associate: "Associate", mid: "Mid level", senior: "Senior", lead: "Lead / Principal" } as const;
const MODE = { any: "any work mode", remote: "remote only", hybrid: "hybrid", onsite: "on-site" } as const;
const MODE_SHORT = { any: "Any", remote: "Remote only", hybrid: "Hybrid", onsite: "On-site" } as const;
export const LABELS = { JOB_TYPE, SENIORITY, MODE, MODE_SHORT };

/** One readable line: "Associate Product Management · Noida · any work mode · targets Amazon". */
export function filterSummary(f: Filter) {
  const parts = [`${SENIORITY[f.seniority]} ${f.function}`, f.locations.join(", "), MODE[f.remote]];
  if (f.jobType !== "full-time") parts.push(JOB_TYPE[f.jobType].toLowerCase());
  if (f.targetCompanies.length) parts.push(`targets ${f.targetCompanies.slice(0, 3).join(", ")}${f.targetCompanies.length > 3 ? ` +${f.targetCompanies.length - 3}` : ""}`);
  return parts.filter(Boolean).join(" · ");
}

export function timeAgo(iso?: string) {
  if (!iso) return "never";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function runLabel(x: Pick<Search, "createdAt" | "trigger">) {
  return `${new Date(x.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}${x.trigger === "daily" ? " (daily)" : ""}`;
}

/**
 * Drives every running search: each step call runs one short, resumable slice on the server.
 * Lives at the dashboard level so searches keep going while the user moves between pages.
 */
export function useSearchRunner(searches: Search[], reload: () => Promise<void>, notify: Notify) {
  const [live, setLive] = React.useState<Record<string, Search>>({});
  const activeKey = searches.filter((x) => x.status === "running" || x.status === "queued").map((x) => x.id).sort().join(",");

  React.useEffect(() => {
    if (!activeKey) return;
    let stopped = false;
    const run = async (id: string) => {
      let failures = 0;
      while (!stopped) {
        try {
          const r = await api<{ search: Search & { advanced: boolean } }>(`/api/searches/${id}/step`, { method: "POST" });
          failures = 0;
          setLive((m) => ({ ...m, [id]: r.search }));
          if (r.search.status !== "running") {
            if (r.search.status === "completed") {
              const n = r.search.stats.newJobs ?? r.search.stats.stored ?? 0;
              notify(`"${r.search.filterName ?? "Search"}" finished: ${r.search.stats.stored ?? 0} matches, ${n} new.`, "success");
            } else notify(`"${r.search.filterName ?? "Search"}" stopped: ${r.search.error ?? "unknown error"}`, "error");
            return true;
          }
          const wait = r.search.nextRunAt ? Math.max(2_000, new Date(r.search.nextRunAt).getTime() - Date.now()) : r.search.advanced ? 300 : 3_000;
          await new Promise((res) => setTimeout(res, Math.min(wait, 60_000)));
        } catch {
          failures++;
          if (failures >= 5) return false;
          await new Promise((res) => setTimeout(res, 4_000 * failures));
        }
      }
      return false;
    };
    (async () => {
      const done = await Promise.all(activeKey.split(",").map(run));
      if (!stopped && done.some(Boolean)) await reload();
    })();
    return () => {
      stopped = true;
    };
  }, [activeKey, reload, notify]);

  return React.useCallback((x: Search) => (live[x.id] && live[x.id]!.id === x.id ? { ...x, ...live[x.id] } : x), [live]);
}
