"use client";

import * as React from "react";
import {
  Badge, Body1, Button, Caption1, Checkbox, CounterBadge, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Divider,
  DrawerBody, DrawerHeader, DrawerHeaderTitle, Dropdown, Input, Link, makeStyles, MessageBar, MessageBarBody, MessageBarTitle, Option, OverlayDrawer, Spinner,
  Tab, TabList, Table, TableBody, TableCell, TableCellLayout, TableHeader, TableHeaderCell, TableRow, Text, Title3, tokens, Tooltip,
} from "@fluentui/react-components";
import {
  ArrowDownloadRegular, CheckmarkCircleRegular, DismissRegular, OpenRegular, StarRegular, WarningRegular, CopyRegular, SearchRegular,
  ArrowUndoRegular, SendRegular, DocumentArrowDownRegular,
} from "@fluentui/react-icons";
import { api } from "./api";
import { runLabel } from "./common";
import type { JobDetail, JobItem, Me, Notify } from "./types";

const useStyles = makeStyles({
  toolbar: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: tokens.spacingHorizontalM, flexWrap: "wrap", marginBottom: tokens.spacingVerticalM },
  filters: { display: "flex", gap: tokens.spacingHorizontalS, flexWrap: "wrap", alignItems: "center", marginBottom: tokens.spacingVerticalM },
  dd: { minWidth: "180px" },
  bulk: { display: "flex", gap: tokens.spacingHorizontalS, alignItems: "center", flexWrap: "wrap", padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`, backgroundColor: tokens.colorBrandBackground2, borderRadius: tokens.borderRadiusMedium, marginBottom: tokens.spacingVerticalS },
  found: { display: "flex", flexDirection: "column", gap: "2px", alignItems: "flex-start" },
  actions: { display: "flex", gap: tokens.spacingHorizontalS, flexWrap: "wrap", alignItems: "center" },
  tableWrap: { backgroundColor: tokens.colorNeutralBackground1, borderRadius: tokens.borderRadiusLarge, boxShadow: tokens.shadow4, overflowX: "auto" },
  title: { cursor: "pointer", color: tokens.colorBrandForeground1, ":hover": { textDecoration: "underline" } },
  empty: { padding: tokens.spacingVerticalXXL, textAlign: "center" },
  section: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalS, marginBottom: tokens.spacingVerticalL },
  desc: { whiteSpace: "pre-wrap", maxHeight: "320px", overflowY: "auto", fontSize: tokens.fontSizeBase200, backgroundColor: tokens.colorNeutralBackground2, padding: tokens.spacingHorizontalM, borderRadius: tokens.borderRadiusMedium },
  bullet: { padding: tokens.spacingVerticalS, borderLeft: `3px solid ${tokens.colorBrandStroke1}`, paddingLeft: tokens.spacingHorizontalM, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXXS },
  bulletFlag: { borderLeftColor: tokens.colorPaletteYellowBorderActive },
  added: { backgroundColor: tokens.colorPaletteGreenBackground2, color: tokens.colorPaletteGreenForeground2, borderRadius: "2px" },
  removed: { backgroundColor: tokens.colorPaletteRedBackground2, color: tokens.colorPaletteRedForeground2, textDecoration: "line-through", borderRadius: "2px" },
});

const STATUS_TABS = [
  { value: "new", label: "New" },
  { value: "shortlisted", label: "Shortlisted" },
  { value: "approved", label: "Ready to apply" },
  { value: "applied", label: "Applied" },
  { value: "dismissed", label: "Dismissed" },
] as const;

function scoreColor(n: number) {
  return n >= 75 ? "success" : n >= 55 ? "brand" : n >= 40 ? "warning" : "subtle";
}

export interface JobScope { filterId?: string; searchId?: string; status: string }

export function JobsTab({ me, scope, setScope, notify, onChanged }: {
  me: Me; scope: JobScope; setScope: (s: JobScope) => void; notify: Notify; onChanged: () => void;
}) {
  const s = useStyles();
  const { status } = scope;
  const [jobs, setJobs] = React.useState<JobItem[] | null>(null);
  const [counts, setCounts] = React.useState<Record<string, number>>({});
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [confirm, setConfirm] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [debouncedQ, setDebouncedQ] = React.useState("");
  const [minScore, setMinScore] = React.useState(0);
  const [sort, setSort] = React.useState<"score" | "newest">("score");

  React.useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const params = React.useMemo(() => {
    const p = new URLSearchParams();
    if (scope.filterId) p.set("filterId", scope.filterId);
    if (scope.searchId) p.set("searchId", scope.searchId);
    if (debouncedQ) p.set("q", debouncedQ);
    if (minScore) p.set("minScore", String(minScore));
    if (sort !== "score") p.set("sort", sort);
    return p;
  }, [scope.filterId, scope.searchId, debouncedQ, minScore, sort]);

  const load = React.useCallback(async () => {
    setJobs(null);
    setSelected(new Set());
    const p = new URLSearchParams(params);
    p.set("status", status);
    const r = await api<{ jobs: JobItem[]; counts: Record<string, number> }>(`/api/jobs?${p}`);
    setJobs(r.jobs);
    setCounts(r.counts);
  }, [params, status]);

  React.useEffect(() => {
    load().catch((e) => notify(e.message, "error"));
  }, [load, notify]);

  const filter = me.filters.find((f) => f.id === scope.filterId);
  const runs = me.searches.filter((x) => x.status === "completed" && (!scope.filterId || x.filterId === scope.filterId));
  const latestIds = new Set(me.filters.map((f) => f.lastSearchId).filter(Boolean) as string[]);

  async function bulk(st: "shortlisted" | "dismissed" | "new" | "applied", ids = [...selected]) {
    try {
      const r = await api<{ updated: number }>("/api/jobs", { method: "PATCH", json: { jobIds: ids, status: st } });
      const verb = { shortlisted: "Shortlisted", dismissed: "Dismissed", new: "Restored", applied: "Marked as applied" }[st];
      notify(`${verb}: ${r.updated} job${r.updated === 1 ? "" : "s"}`, "success");
      setOpenId(null);
      await load();
      onChanged();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Update failed", "error");
    }
  }

  async function approve() {
    setBusy(true);
    try {
      const r = await api<{ approved: number; remainingToday: number | null }>("/api/applications/approve", { method: "POST", json: { jobIds: [...selected] } });
      notify(`${r.approved} job${r.approved === 1 ? "" : "s"} moved to Ready to apply.${r.remainingToday != null ? ` ${r.remainingToday} approvals left today.` : ""}`, "success");
      setConfirm(false);
      await load();
      onChanged();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Approval failed", "error");
    } finally {
      setBusy(false);
    }
  }

  const toggle = (id: string) => setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allSelected = jobs && jobs.length > 0 && jobs.every((j) => selected.has(j.id));
  const exportHref = `/api/jobs/export?${params}`;

  return (
    <>
      <div className={s.filters}>
        <Dropdown
          className={s.dd}
          aria-label="Filter"
          value={filter ? filter.name : "All filters"}
          selectedOptions={[scope.filterId ?? "all"]}
          onOptionSelect={(_, d) => setScope({ status, filterId: d.optionValue === "all" ? undefined : d.optionValue, searchId: undefined })}
        >
          <Option value="all">All filters</Option>
          {me.filters.map((f) => <Option key={f.id} value={f.id}>{f.name}</Option>)}
        </Dropdown>
        <Dropdown
          className={s.dd}
          aria-label="Search run"
          value={scope.searchId ? (runs.find((r) => r.id === scope.searchId) ? `Run: ${runLabel(runs.find((r) => r.id === scope.searchId)!)}` : "One run") : "All runs"}
          selectedOptions={[scope.searchId ?? "all"]}
          onOptionSelect={(_, d) => setScope({ ...scope, searchId: d.optionValue === "all" ? undefined : d.optionValue })}
        >
          <Option value="all">All runs</Option>
          {runs.slice(0, 30).map((r) => (
            <Option key={r.id} value={r.id} text={`Run: ${runLabel(r)}`}>{`${scope.filterId ? "" : `${r.filterName ?? "Search"} · `}${runLabel(r)} · ${r.stats.stored ?? 0} matches`}</Option>
          ))}
        </Dropdown>
        <Input contentBefore={<SearchRegular />} placeholder="Search title, company, place" value={q} onChange={(_, d) => setQ(d.value)} aria-label="Search jobs" />
        <Dropdown
          aria-label="Minimum match"
          value={minScore ? `Match ${minScore}+` : "Any match"}
          selectedOptions={[String(minScore)]}
          onOptionSelect={(_, d) => setMinScore(Number(d.optionValue))}
          style={{ minWidth: 130 }}
        >
          <Option value="0">Any match</Option>
          <Option value="50">Match 50+</Option>
          <Option value="70">Match 70+</Option>
          <Option value="85">Match 85+</Option>
        </Dropdown>
        <Dropdown aria-label="Sort" value={sort === "score" ? "Best match first" : "Newest first"} selectedOptions={[sort]} onOptionSelect={(_, d) => setSort(d.optionValue as "score" | "newest")} style={{ minWidth: 150 }}>
          <Option value="score">Best match first</Option>
          <Option value="newest">Newest first</Option>
        </Dropdown>
        <Button as="a" href={exportHref} icon={<ArrowDownloadRegular />}>Export to Excel</Button>
      </div>

      <div className={s.toolbar}>
        <TabList selectedValue={status} onTabSelect={(_, d) => setScope({ ...scope, status: String(d.value) })}>
          {STATUS_TABS.map((t) => (
            <Tab key={t.value} value={t.value}>
              {t.label} <CounterBadge count={counts[t.value] ?? 0} showZero appearance="ghost" color="informative" size="small" />
            </Tab>
          ))}
        </TabList>
      </div>

      {selected.size > 0 && (
        <div className={s.bulk} role="toolbar" aria-label="Bulk actions">
          <Text weight="semibold">{selected.size} selected</Text>
          {(status === "new" || status === "shortlisted") && (
            <Button appearance="primary" icon={<CheckmarkCircleRegular />} onClick={() => setConfirm(true)}>Approve to apply</Button>
          )}
          {status === "new" && <Button icon={<StarRegular />} onClick={() => bulk("shortlisted")}>Shortlist</Button>}
          {(status === "new" || status === "shortlisted") && <Button icon={<DismissRegular />} onClick={() => bulk("dismissed")}>Dismiss</Button>}
          {status === "approved" && <Button icon={<SendRegular />} onClick={() => bulk("applied")}>Mark applied</Button>}
          {status === "approved" && <Button icon={<DismissRegular />} onClick={() => bulk("dismissed")}>Remove from queue</Button>}
          {(status === "dismissed" || status === "shortlisted") && <Button icon={<ArrowUndoRegular />} onClick={() => bulk("new")}>Move back to New</Button>}
          <Button appearance="subtle" onClick={() => setSelected(new Set())}>Clear selection</Button>
        </div>
      )}

      <div className={s.tableWrap}>
        {jobs === null ? (
          <div className={s.empty}><Spinner label="Loading jobs…" /></div>
        ) : jobs.length === 0 ? (
          <div className={s.empty}>
            <Body1>{debouncedQ || minScore ? "No jobs match these filters." : status === "new" ? "No new matches here. Run a search from Overview or Filters." : "Nothing here yet."}</Body1>
          </div>
        ) : (
          <Table aria-label="Jobs" size="medium">
            <TableHeader>
              <TableRow>
                {status !== "applied" && (
                  <TableHeaderCell style={{ width: 44 }}>
                    <Checkbox aria-label="Select all" checked={allSelected ? true : selected.size ? "mixed" : false} onChange={() => setSelected(allSelected ? new Set() : new Set(jobs.map((j) => j.id)))} />
                  </TableHeaderCell>
                )}
                <TableHeaderCell style={{ width: 64 }}>Match</TableHeaderCell>
                <TableHeaderCell>Role</TableHeaderCell>
                <TableHeaderCell>Location</TableHeaderCell>
                <TableHeaderCell style={{ width: 190 }}>Found by</TableHeaderCell>
                <TableHeaderCell style={{ width: 130 }}>Resume</TableHeaderCell>
                <TableHeaderCell style={{ width: 190 }}>Actions</TableHeaderCell>
              </TableRow>
            </TableHeader>
            <TableBody>
              {jobs.map((j) => {
                const isNew = j.firstSearchId && latestIds.has(j.firstSearchId) && j.status === "new";
                return (
                  <TableRow key={j.id}>
                    {status !== "applied" && (
                      <TableCell><Checkbox aria-label={`Select ${j.title}`} checked={selected.has(j.id)} onChange={() => toggle(j.id)} /></TableCell>
                    )}
                    <TableCell><Badge appearance="filled" color={scoreColor(j.score)}>{j.score}</Badge></TableCell>
                    <TableCell>
                      <TableCellLayout description={`${j.company} · via ${j.source}${j.salary ? ` · ${j.salary}` : ""}`}>
                        <span role="button" tabIndex={0} className={s.title} onClick={() => setOpenId(j.id)} onKeyDown={(e) => e.key === "Enter" && setOpenId(j.id)}>{j.title}</span>
                      </TableCellLayout>
                    </TableCell>
                    <TableCell><TableCellLayout description={j.remote !== "unknown" ? j.remote : undefined}>{j.location || "—"}</TableCellLayout></TableCell>
                    <TableCell>
                      <div className={s.found}>
                        <Badge appearance="outline" color="brand" shape="rounded">{j.filterName}</Badge>
                        <Caption1>{new Date(j.foundAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}{j.searchIds.length > 1 ? ` · seen in ${j.searchIds.length} runs` : ""}</Caption1>
                        {isNew && <Badge appearance="tint" color="success" size="small">New in latest run</Badge>}
                      </div>
                    </TableCell>
                    <TableCell>
                      {j.hasTailored ? (
                        j.tailoredFlags ? <Badge appearance="tint" color="warning" icon={<WarningRegular />}>Review {j.tailoredFlags}</Badge> : <Badge appearance="tint" color="success">Tailored</Badge>
                      ) : <Caption1>Original</Caption1>}
                    </TableCell>
                    <TableCell>
                      <div className={s.actions}>
                        {status === "new" && <Tooltip content="Shortlist" relationship="label"><Button size="small" icon={<StarRegular />} onClick={() => bulk("shortlisted", [j.id])} /></Tooltip>}
                        {(status === "new" || status === "shortlisted") && <Tooltip content="Dismiss" relationship="label"><Button size="small" icon={<DismissRegular />} onClick={() => bulk("dismissed", [j.id])} /></Tooltip>}
                        {status === "dismissed" && <Tooltip content="Move back to New" relationship="label"><Button size="small" icon={<ArrowUndoRegular />} onClick={() => bulk("new", [j.id])} /></Tooltip>}
                        {(status === "approved" || status === "applied") && (
                          <>
                            <Button size="small" as="a" href={j.applyUrl} target="_blank" rel="noopener noreferrer" icon={<OpenRegular />}>Apply</Button>
                            <Tooltip content="Download resume PDF" relationship="label"><Button size="small" as="a" href={`/api/jobs/${j.id}/resume`} icon={<DocumentArrowDownRegular />} /></Tooltip>
                          </>
                        )}
                        {status === "approved" && <Button size="small" appearance="subtle" onClick={() => bulk("applied", [j.id])}>Applied</Button>}
                        {status !== "approved" && status !== "applied" && <Button size="small" appearance="subtle" onClick={() => setOpenId(j.id)}>Details</Button>}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>

      <Dialog open={confirm} onOpenChange={(_, d) => setConfirm(d.open)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Approve {selected.size} job{selected.size === 1 ? "" : "s"}?</DialogTitle>
            <DialogContent>
              <Body1 as="p">
                They move to Ready to apply, with your resume PDF and a direct link to each employer&apos;s application page. The autofill extension can fill
                the forms; you still press Submit on each one.
              </Body1>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setConfirm(false)}>Cancel</Button>
              <Button appearance="primary" disabled={busy} onClick={approve}>{busy ? "Approving…" : "Approve"}</Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>

      <JobDrawer id={openId} onClose={() => setOpenId(null)} onStatus={(id, st) => bulk(st as "shortlisted" | "dismissed", [id])} notify={notify} />
    </>
  );
}

function JobDrawer({ id, onClose, onStatus, notify }: { id: string | null; onClose: () => void; onStatus: (id: string, s: string) => void; notify: (m: string, i?: "success" | "error") => void }) {
  const s = useStyles();
  const [job, setJob] = React.useState<JobDetail | null>(null);

  React.useEffect(() => {
    setJob(null);
    if (!id) return;
    api<{ job: JobDetail }>(`/api/jobs/${id}`).then((r) => setJob(r.job)).catch((e) => notify(e.message, "error"));
  }, [id, notify]);

  const copyResume = async () => {
    if (!job?.tailored) return;
    const text = [job.tailored.summary, "", ...job.tailored.bullets.map((b) => `• ${b.text}`)].join("\n");
    await navigator.clipboard.writeText(text);
    notify("Tailored resume copied", "success");
  };

  return (
    <OverlayDrawer open={Boolean(id)} onOpenChange={(_, d) => !d.open && onClose()} position="end" size="large">
      <DrawerHeader>
        <DrawerHeaderTitle action={<Button appearance="subtle" aria-label="Close" icon={<DismissRegular />} onClick={onClose} />}>
          {job ? job.title : "Loading…"}
        </DrawerHeaderTitle>
        {job && <Caption1>{job.company} · {job.location || job.remote} · match {job.score}/100</Caption1>}
      </DrawerHeader>
      <DrawerBody>
        {!job ? <Spinner /> : (
          <>
            <div className={s.section}>
              <div className={s.actions}>
                <Button as="a" href={job.url} target="_blank" rel="noopener noreferrer" icon={<OpenRegular />}>View posting</Button>
                {(job.status === "new") && <Button icon={<StarRegular />} onClick={() => onStatus(job.id, "shortlisted")}>Shortlist</Button>}
                {(job.status === "new" || job.status === "shortlisted") && <Button appearance="subtle" onClick={() => onStatus(job.id, "dismissed")}>Dismiss</Button>}
              </div>
            </div>
            <div className={s.section}>
              <Title3 as="h3">Why it matches</Title3>
              {job.matchReasons.length ? <ul>{job.matchReasons.map((r, i) => <li key={i}><Body1>{r}</Body1></li>)}</ul> : <Caption1>No reasons recorded.</Caption1>}
              {job.gaps.length > 0 && (<><Text weight="semibold">Possible gaps</Text><ul>{job.gaps.map((g, i) => <li key={i}><Body1>{g}</Body1></li>)}</ul></>)}
            </div>
            <Divider />
            <div className={s.section} style={{ marginTop: 16 }}>
              <div className={s.toolbar} style={{ marginBottom: 0 }}>
                <Title3 as="h3">Tailored resume</Title3>
                {job.tailored && <Button size="small" icon={<CopyRegular />} onClick={copyResume}>Copy</Button>}
              </div>
              {!job.tailored ? <Caption1>This role wasn&apos;t in the top matches selected for tailoring.</Caption1> : (
                <>
                  {job.tailored.serverFactCheck.length > 0 ? (
                    <MessageBar intent="warning">
                      <MessageBarBody>
                        <MessageBarTitle>Check {job.tailored.serverFactCheck.length} item(s) before using</MessageBarTitle>
                        Our fact-checker couldn&apos;t match some wording to your resume. Flagged bullets are marked below.
                      </MessageBarBody>
                    </MessageBar>
                  ) : (
                    <MessageBar intent="success"><MessageBarBody>Every bullet traces back to a line in your resume.</MessageBarBody></MessageBar>
                  )}
                  {job.tailored.summary && <Body1><strong>Summary:</strong> {job.tailored.summary}</Body1>}
                  <Caption1>Green is reworded text, red strikethrough is your original wording.</Caption1>
                  {job.tailored.bullets.map((b, i) => {
                    const issues = job.tailored!.serverFactCheck.filter((x) => x.bullet === i);
                    return (
                      <div key={i} className={`${s.bullet} ${b.flagged ? s.bulletFlag : ""}`}>
                        <Body1>
                          {b.diff.map((p, k) => <span key={k} className={p.added ? s.added : p.removed ? s.removed : undefined}>{p.value}</span>)}
                        </Body1>
                        <Caption1>Source: resume line{b.sourceLines.length > 1 ? "s" : ""} {b.sourceLines.join(", ")}</Caption1>
                        {issues.map((x, k) => <Caption1 key={k} style={{ color: tokens.colorPaletteDarkOrangeForeground1 }}>⚠ {x.detail}</Caption1>)}
                      </div>
                    );
                  })}
                  {job.tailored.coverNote && (<><Text weight="semibold">Cover note</Text><Body1 style={{ whiteSpace: "pre-wrap" }}>{job.tailored.coverNote}</Body1></>)}
                </>
              )}
            </div>
            <Divider />
            <div className={s.section} style={{ marginTop: 16 }}>
              <Title3 as="h3">Job description</Title3>
              <div className={s.desc}>{job.description || "No description provided by the source."}</div>
              <Caption1>Source: {job.source}. <Link href={job.url} target="_blank" rel="noopener noreferrer">Original listing</Link></Caption1>
              <Button as="a" href={`/api/jobs/${job.id}/resume`} appearance="secondary" icon={<ArrowDownloadRegular />}>{job.tailored ? "Download tailored resume (PDF)" : "Download resume (PDF)"}</Button>
            </div>
          </>
        )}
      </DrawerBody>
    </OverlayDrawer>
  );
}
