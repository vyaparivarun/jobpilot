"use client";

import * as React from "react";
import {
  Badge, Body1, Button, Caption1, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Divider,
  DrawerBody, DrawerHeader, DrawerHeaderTitle, Link, makeStyles, MessageBar, MessageBarBody, MessageBarTitle, OverlayDrawer, Spinner,
  Tab, TabList, Table, TableBody, TableCell, TableCellLayout, TableHeader, TableHeaderCell, TableRow, Text, Title3, tokens, Tooltip,
} from "@fluentui/react-components";
import {
  ArrowDownloadRegular, CheckmarkCircleRegular, DismissRegular, OpenRegular, StarRegular, WarningRegular, CopyRegular,
} from "@fluentui/react-icons";
import { api } from "./api";
import type { JobDetail, JobItem } from "./types";

const useStyles = makeStyles({
  toolbar: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: tokens.spacingHorizontalM, flexWrap: "wrap", marginBottom: tokens.spacingVerticalM },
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
  { value: "new", label: "New matches" },
  { value: "shortlisted", label: "Shortlisted" },
  { value: "approved", label: "Approved" },
  { value: "applied", label: "Applied" },
  { value: "dismissed", label: "Dismissed" },
] as const;

function scoreColor(n: number) {
  return n >= 75 ? "success" : n >= 55 ? "brand" : n >= 40 ? "warning" : "subtle";
}

export function JobsTab({ notify }: { notify: (m: string, i?: "success" | "error") => void }) {
  const s = useStyles();
  const [status, setStatus] = React.useState<string>("new");
  const [jobs, setJobs] = React.useState<JobItem[] | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [confirm, setConfirm] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    setJobs(null);
    setSelected(new Set());
    const r = await api<{ jobs: JobItem[] }>(`/api/jobs?status=${status}`);
    setJobs(r.jobs);
  }, [status]);

  React.useEffect(() => {
    load().catch((e) => notify(e.message, "error"));
  }, [load, notify]);

  async function setJobStatus(id: string, st: string) {
    try {
      await api(`/api/jobs/${id}`, { method: "PATCH", json: { status: st } });
      setJobs((j) => j?.filter((x) => x.id !== id) ?? null);
      setOpenId(null);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Update failed", "error");
    }
  }

  async function approve() {
    setBusy(true);
    try {
      const r = await api<{ approved: number; remainingToday: number | null }>("/api/applications/approve", { method: "POST", json: { jobIds: [...selected] } });
      notify(`${r.approved} application${r.approved === 1 ? "" : "s"} approved.${r.remainingToday != null ? ` ${r.remainingToday} approvals left today.` : ""}`, "success");
      setConfirm(false);
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Approval failed", "error");
    } finally {
      setBusy(false);
    }
  }

  const toggle = (id: string) => setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const canSelect = status === "new" || status === "shortlisted";
  const allSelected = jobs && jobs.length > 0 && jobs.every((j) => selected.has(j.id));

  return (
    <>
      <div className={s.toolbar}>
        <TabList selectedValue={status} onTabSelect={(_, d) => setStatus(String(d.value))}>
          {STATUS_TABS.map((t) => <Tab key={t.value} value={t.value}>{t.label}</Tab>)}
        </TabList>
        <div className={s.actions}>
          {canSelect && (
            <Button appearance="primary" icon={<CheckmarkCircleRegular />} disabled={selected.size === 0} onClick={() => setConfirm(true)}>
              Approve {selected.size || ""} for application
            </Button>
          )}
          <Button as="a" href="/api/jobs/export" icon={<ArrowDownloadRegular />}>Export to Excel</Button>
        </div>
      </div>

      <div className={s.tableWrap}>
        {jobs === null ? (
          <div className={s.empty}><Spinner label="Loading jobs…" /></div>
        ) : jobs.length === 0 ? (
          <div className={s.empty}><Body1>Nothing here yet. {status === "new" ? "Run a search from the Profile tab." : ""}</Body1></div>
        ) : (
          <Table aria-label="Jobs" size="medium">
            <TableHeader>
              <TableRow>
                {canSelect && (
                  <TableHeaderCell style={{ width: 44 }}>
                    <Checkbox aria-label="Select all" checked={allSelected ? true : selected.size ? "mixed" : false}
                      onChange={() => setSelected(allSelected ? new Set() : new Set(jobs.slice(0, 25).map((j) => j.id)))} />
                  </TableHeaderCell>
                )}
                <TableHeaderCell style={{ width: 70 }}>Match</TableHeaderCell>
                <TableHeaderCell>Role</TableHeaderCell>
                <TableHeaderCell>Location</TableHeaderCell>
                <TableHeaderCell style={{ width: 150 }}>Tailored resume</TableHeaderCell>
                <TableHeaderCell style={{ width: 200 }}>Actions</TableHeaderCell>
              </TableRow>
            </TableHeader>
            <TableBody>
              {jobs.map((j) => (
                <TableRow key={j.id}>
                  {canSelect && (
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
                    {j.hasTailored ? (
                      j.tailoredFlags ? <Badge appearance="tint" color="warning" icon={<WarningRegular />}>Review {j.tailoredFlags}</Badge> : <Badge appearance="tint" color="success">Ready</Badge>
                    ) : <Caption1>Not tailored</Caption1>}
                  </TableCell>
                  <TableCell>
                    <div className={s.actions}>
                      {status === "new" && <Tooltip content="Shortlist" relationship="label"><Button size="small" icon={<StarRegular />} onClick={() => setJobStatus(j.id, "shortlisted")} /></Tooltip>}
                      {(status === "new" || status === "shortlisted") && <Tooltip content="Dismiss" relationship="label"><Button size="small" icon={<DismissRegular />} onClick={() => setJobStatus(j.id, "dismissed")} /></Tooltip>}
                      {status === "approved" && (
                        <>
                          <Button size="small" as="a" href={j.applyUrl} target="_blank" rel="noopener noreferrer" icon={<OpenRegular />}>Apply</Button>
                          <Button size="small" appearance="subtle" onClick={() => setJobStatus(j.id, "applied")}>Mark applied</Button>
                        </>
                      )}
                      {status !== "approved" && <Button size="small" appearance="subtle" onClick={() => setOpenId(j.id)}>Details</Button>}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      <Dialog open={confirm} onOpenChange={(_, d) => setConfirm(d.open)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Approve {selected.size} application{selected.size === 1 ? "" : "s"}?</DialogTitle>
            <DialogContent>
              <Body1 as="p">
                Approved jobs move to the Approved tab with the tailored resume and a direct link to the employer&apos;s application page. You submit each
                one yourself, so every application goes out under your name with your review.
              </Body1>
              <Caption1>Approved jobs move to your apply queue.</Caption1>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setConfirm(false)}>Cancel</Button>
              <Button appearance="primary" disabled={busy} onClick={approve}>{busy ? "Approving…" : "Approve"}</Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>

      <JobDrawer id={openId} onClose={() => setOpenId(null)} onStatus={setJobStatus} notify={notify} />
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
