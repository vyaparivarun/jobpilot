"use client";

import * as React from "react";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import Link from "@mui/material/Link";
import MenuItem from "@mui/material/MenuItem";
import Pagination from "@mui/material/Pagination";
import Paper from "@mui/material/Paper";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useTheme } from "@mui/material/styles";
import ExpandMoreOutlined from "@mui/icons-material/ExpandMoreOutlined";
import SearchOutlined from "@mui/icons-material/SearchOutlined";
import StarBorderOutlined from "@mui/icons-material/StarBorderOutlined";
import CloseOutlined from "@mui/icons-material/CloseOutlined";
import UndoOutlined from "@mui/icons-material/UndoOutlined";
import OpenInNewOutlined from "@mui/icons-material/OpenInNewOutlined";
import DownloadOutlined from "@mui/icons-material/DownloadOutlined";
import ContentCopyOutlined from "@mui/icons-material/ContentCopyOutlined";
import FileDownloadOutlined from "@mui/icons-material/FileDownloadOutlined";
import { api } from "./api";
import { runLabel } from "./common";
import type { JobDetail, JobItem, Me, Notify, RunGroup } from "./types";

const STATUSES = [
  { value: "new", label: "To review" },
  { value: "shortlisted", label: "Shortlisted" },
  { value: "approved", label: "Ready to apply" },
  { value: "applied", label: "Applied" },
  { value: "dismissed", label: "Dismissed" },
] as const;
const PAGE_SIZE = 10;

export interface JobScope { filterId?: string; status: string }

function ScoreBadge({ n }: { n: number }) {
  const t = useTheme();
  const [bg, fg] = n >= 75 ? [t.m3.tertiaryContainer, t.m3.onTertiaryContainer] : n >= 55 ? [t.m3.primaryContainer, t.m3.onPrimaryContainer] : [t.m3.surfaceContainerHighest, t.m3.onSurfaceVariant];
  return (
    <Tooltip title={`Match score ${n} out of 100`}>
      <Box sx={{ width: 44, height: 44, borderRadius: "50%", bgcolor: bg, color: fg, display: "grid", placeItems: "center", fontWeight: 500, flexShrink: 0 }}>{n}</Box>
    </Tooltip>
  );
}

export function JobsTab({ me, scope, setScope, notify, onChanged }: { me: Me; scope: JobScope; setScope: (s: JobScope) => void; notify: Notify; onChanged: () => void }) {
  const t = useTheme();
  const filterId = scope.filterId && me.filters.some((f) => f.id === scope.filterId) ? scope.filterId : me.filters[0]?.id;
  const filter = me.filters.find((f) => f.id === filterId);
  const status = scope.status;
  const [counts, setCounts] = React.useState<Record<string, number>>({});
  const [runs, setRuns] = React.useState<{ runs: RunGroup[]; earlier: number } | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [confirm, setConfirm] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [debouncedQ, setDebouncedQ] = React.useState("");
  const [sort, setSort] = React.useState<"score" | "newest">("score");
  const [version, setVersion] = React.useState(0);

  React.useEffect(() => {
    const id = setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);

  React.useEffect(() => {
    if (!filterId) return;
    setRuns(null);
    setSelected(new Set());
    Promise.all([
      api<{ counts: Record<string, number> }>(`/api/jobs?filterId=${filterId}&pageSize=5`),
      api<{ runs: RunGroup[]; earlier: number }>(`/api/jobs/runs?filterId=${filterId}&status=${status}`),
    ])
      .then(([c, r]) => {
        setCounts(c.counts);
        setRuns(r);
      })
      .catch((e) => notify(e.message, "error"));
  }, [filterId, status, version, notify]);

  const refresh = () => {
    setVersion((v) => v + 1);
    onChanged();
  };

  async function bulk(st: "shortlisted" | "dismissed" | "new" | "applied", ids = [...selected]) {
    try {
      const r = await api<{ updated: number }>("/api/jobs", { method: "PATCH", json: { jobIds: ids, status: st } });
      const verb = { shortlisted: "Shortlisted", dismissed: "Dismissed", new: "Moved back to review", applied: "Marked as applied" }[st];
      notify(`${verb}: ${r.updated} job${r.updated === 1 ? "" : "s"}`, "success");
      setOpenId(null);
      refresh();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Update failed", "error");
    }
  }

  async function approve() {
    setBusy(true);
    try {
      const r = await api<{ approved: number }>("/api/applications/approve", { method: "POST", json: { jobIds: [...selected] } });
      notify(`${r.approved} job${r.approved === 1 ? "" : "s"} moved to Ready to apply`, "success");
      setConfirm(false);
      refresh();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Approval failed", "error");
    } finally {
      setBusy(false);
    }
  }

  const toggle = React.useCallback((id: string) => setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; }), []);

  if (!me.filters.length) {
    return <Card sx={{ p: 5, textAlign: "center" }}><Typography>Create a search filter first. Its jobs will show up here, grouped by run.</Typography></Card>;
  }

  const latestRunId = filter?.lastSearchId;
  const total = (runs?.runs.reduce((a, r) => a + r.count, 0) ?? 0) + (runs?.earlier ?? 0);

  return (
    <Box sx={{ pb: selected.size ? 10 : 0 }}>
      <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: "wrap", rowGap: 1 }} role="tablist" aria-label="Filters">
        {me.filters.map((f) => (
          <Chip
            key={f.id}
            role="tab"
            aria-selected={f.id === filterId}
            label={f.name}
            onClick={() => setScope({ filterId: f.id, status })}
            variant={f.id === filterId ? "filled" : "outlined"}
            sx={f.id === filterId ? { bgcolor: t.m3.secondaryContainer, color: t.m3.onSecondaryContainer } : undefined}
          />
        ))}
      </Stack>

      <Box sx={{ overflowX: "auto", mb: 2 }}>
        <ToggleButtonGroup exclusive size="small" value={status} onChange={(_, v) => v && setScope({ filterId, status: v })} aria-label="Job status">
          {STATUSES.map((s) => <ToggleButton key={s.value} value={s.value} sx={{ whiteSpace: "nowrap" }}>{s.label}&nbsp;<Typography component="span" variant="caption" sx={{ opacity: 0.75 }}>{counts[s.value] ?? 0}</Typography></ToggleButton>)}
        </ToggleButtonGroup>
      </Box>

      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mb: 3 }}>
        <TextField size="small" placeholder="Search title, company or place" value={q} onChange={(e) => setQ(e.target.value)} slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchOutlined /></InputAdornment> } }} sx={{ maxWidth: { sm: 360 } }} />
        <TextField select size="small" value={sort} onChange={(e) => setSort(e.target.value as "score" | "newest")} sx={{ width: { sm: 200 } }} aria-label="Sort">
          <MenuItem value="score">Best match first</MenuItem>
          <MenuItem value="newest">Newest first</MenuItem>
        </TextField>
        <Box sx={{ flex: 1 }} />
        <Button variant="text" startIcon={<FileDownloadOutlined />} href={`/api/jobs/export?filterId=${filterId}&status=${status}`}>Export to Excel</Button>
      </Stack>

      {runs === null ? (
        <Stack spacing={1.5}>{[0, 1].map((i) => <Skeleton key={i} variant="rounded" height={64} />)}</Stack>
      ) : total === 0 ? (
        <Card sx={{ p: 5, textAlign: "center" }}>
          <Typography color="text.secondary">
            {status === "new" ? "Nothing to review for this filter. Run it again from Home or Filters to look for new jobs." : `No jobs in ${STATUSES.find((s) => s.value === status)!.label.toLowerCase()} for this filter.`}
          </Typography>
        </Card>
      ) : (
        <>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {total} job{total === 1 ? "" : "s"}, grouped by the run that first found them. Newest run first.
          </Typography>
          {runs.runs.map((r, i) => (
            <RunSection
              key={r.id}
              title={runLabel(r)}
              subtitle={`${r.count} job${r.count === 1 ? "" : "s"} · best match ${r.best}`}
              badge={r.id === latestRunId ? "Latest run" : r.trigger === "daily" ? "Daily" : undefined}
              defaultExpanded={i === 0}
              query={{ filterId: filterId!, status, run: r.id, q: debouncedQ, sort }}
              version={version}
              selected={selected}
              toggle={toggle}
              setSelected={setSelected}
              onOpen={setOpenId}
              onStatus={(id, st) => bulk(st, [id])}
              status={status}
            />
          ))}
          {runs.earlier > 0 && (
            <RunSection
              title="Earlier runs"
              subtitle={`${runs.earlier} job${runs.earlier === 1 ? "" : "s"} from runs that are no longer listed`}
              defaultExpanded={runs.runs.length === 0}
              query={{ filterId: filterId!, status, run: "earlier", q: debouncedQ, sort }}
              version={version}
              selected={selected}
              toggle={toggle}
              setSelected={setSelected}
              onOpen={setOpenId}
              onStatus={(id, st) => bulk(st, [id])}
              status={status}
            />
          )}
        </>
      )}

      {selected.size > 0 && (
        <Paper elevation={3} sx={{ position: "fixed", left: "50%", transform: "translateX(-50%)", bottom: 24, zIndex: 1200, borderRadius: 4, px: 2, py: 1.5, bgcolor: t.m3.surfaceContainerHigh, display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap", maxWidth: "calc(100vw - 32px)" }}>
          <Typography variant="subtitle2" sx={{ mr: 1 }}>{selected.size} selected</Typography>
          {(status === "new" || status === "shortlisted") && <Button variant="contained" onClick={() => setConfirm(true)}>Approve to apply</Button>}
          {status === "new" && <Button variant="tonal" onClick={() => bulk("shortlisted")}>Shortlist</Button>}
          {(status === "new" || status === "shortlisted" || status === "approved") && <Button onClick={() => bulk("dismissed")}>Dismiss</Button>}
          {status === "approved" && <Button variant="contained" onClick={() => bulk("applied")}>Mark applied</Button>}
          {(status === "dismissed" || status === "shortlisted") && <Button onClick={() => bulk("new")}>Move back to review</Button>}
          <IconButton aria-label="Clear selection" onClick={() => setSelected(new Set())}><CloseOutlined /></IconButton>
        </Paper>
      )}

      <Dialog open={confirm} onClose={() => setConfirm(false)} maxWidth="xs">
        <DialogTitle>Approve {selected.size} job{selected.size === 1 ? "" : "s"}?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            They move to Ready to apply with a link to each employer&apos;s application page. The extension can fill the forms; you still press Submit.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirm(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy} onClick={approve}>{busy ? "Approving…" : "Approve"}</Button>
        </DialogActions>
      </Dialog>

      <JobDrawer id={openId} onClose={() => setOpenId(null)} onStatus={(id, st) => bulk(st, [id])} notify={notify} />
    </Box>
  );
}

function RunSection(props: {
  title: string; subtitle: string; badge?: string; defaultExpanded: boolean; status: string;
  query: { filterId: string; status: string; run: string; q: string; sort: string }; version: number;
  selected: Set<string>; toggle: (id: string) => void; setSelected: React.Dispatch<React.SetStateAction<Set<string>>>;
  onOpen: (id: string) => void; onStatus: (id: string, st: "shortlisted" | "dismissed" | "new" | "applied") => void;
}) {
  const t = useTheme();
  const [expanded, setExpanded] = React.useState(props.defaultExpanded);
  const [page, setPage] = React.useState(1);
  const [data, setData] = React.useState<{ jobs: JobItem[]; total: number } | null>(null);
  const { filterId, status, run, q, sort } = props.query;

  React.useEffect(() => setPage(1), [q, sort]);
  React.useEffect(() => {
    if (!expanded) return;
    const p = new URLSearchParams({ filterId, status, run, page: String(page), pageSize: String(PAGE_SIZE), sort });
    if (q) p.set("q", q);
    setData(null);
    api<{ jobs: JobItem[]; total: number }>(`/api/jobs?${p}`).then(setData).catch(() => setData({ jobs: [], total: 0 }));
  }, [expanded, filterId, status, run, page, q, sort, props.version]);

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const pageIds = data?.jobs.map((j) => j.id) ?? [];
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => props.selected.has(id));
  const canSelect = status !== "applied";

  return (
    <Accordion expanded={expanded} onChange={(_, v) => setExpanded(v)} slotProps={{ transition: { unmountOnExit: true } }}>
      <AccordionSummary expandIcon={<ExpandMoreOutlined />} sx={{ px: 2.5 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 0.5 }}>
          <Typography variant="subtitle1">{props.title}</Typography>
          {props.badge && <Chip size="small" label={props.badge} sx={{ bgcolor: t.m3.tertiaryContainer, color: t.m3.onTertiaryContainer }} />}
          <Typography variant="body2" color="text.secondary">{props.subtitle}</Typography>
        </Stack>
      </AccordionSummary>
      <AccordionDetails sx={{ px: 0, pt: 0 }}>
        {canSelect && data && data.jobs.length > 0 && (
          <Box sx={{ px: 2.5, pb: 0.5 }}>
            <Checkbox
              size="small"
              checked={allOnPage}
              indeterminate={!allOnPage && pageIds.some((id) => props.selected.has(id))}
              onChange={() => props.setSelected((prev) => { const n = new Set(prev); pageIds.forEach((id) => (allOnPage ? n.delete(id) : n.add(id))); return n; })}
              slotProps={{ input: { "aria-label": "Select all on this page" } }}
            />
            <Typography component="span" variant="body2" color="text.secondary">Select all on this page</Typography>
          </Box>
        )}
        <Divider />
        {!data ? (
          <Box sx={{ p: 3, textAlign: "center" }}><CircularProgress size={24} /></Box>
        ) : data.jobs.length === 0 ? (
          <Typography sx={{ p: 3 }} color="text.secondary">No jobs match your search here.</Typography>
        ) : (
          data.jobs.map((j) => <JobRow key={j.id} j={j} status={status} checked={props.selected.has(j.id)} canSelect={canSelect} toggle={props.toggle} onOpen={props.onOpen} onStatus={props.onStatus} />)
        )}
        {pages > 1 && (
          <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
            <Pagination count={pages} page={page} onChange={(_, p) => setPage(p)} color="primary" shape="rounded" />
          </Box>
        )}
      </AccordionDetails>
    </Accordion>
  );
}

function JobRow({ j, status, checked, canSelect, toggle, onOpen, onStatus }: {
  j: JobItem; status: string; checked: boolean; canSelect: boolean; toggle: (id: string) => void; onOpen: (id: string) => void;
  onStatus: (id: string, st: "shortlisted" | "dismissed" | "new" | "applied") => void;
}) {
  const t = useTheme();
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, px: 2.5, py: 1.5, borderBottom: `1px solid ${t.m3.outlineVariant}`, "&:last-of-type": { borderBottom: "none" }, "&:hover": { bgcolor: t.m3.surfaceContainer } }}>
      {canSelect && <Checkbox checked={checked} onChange={() => toggle(j.id)} slotProps={{ input: { "aria-label": `Select ${j.title}` } }} />}
      <ScoreBadge n={j.score} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Link component="button" variant="subtitle1" underline="hover" onClick={() => onOpen(j.id)} sx={{ textAlign: "left", color: t.m3.onSurface, fontWeight: 500 }}>{j.title}</Link>
        <Typography variant="body2" color="text.secondary" noWrap>
          {j.company} · {j.location || "Location not stated"}{j.remote === "remote" ? " · Remote" : j.remote === "hybrid" ? " · Hybrid" : ""}{j.salary ? ` · ${j.salary}` : ""}
        </Typography>
      </Box>
      <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", flexShrink: 0 }}>
        {status === "new" && <Tooltip title="Shortlist"><IconButton onClick={() => onStatus(j.id, "shortlisted")} aria-label="Shortlist"><StarBorderOutlined /></IconButton></Tooltip>}
        {(status === "new" || status === "shortlisted") && <Tooltip title="Dismiss"><IconButton onClick={() => onStatus(j.id, "dismissed")} aria-label="Dismiss"><CloseOutlined /></IconButton></Tooltip>}
        {status === "dismissed" && <Tooltip title="Move back to review"><IconButton onClick={() => onStatus(j.id, "new")} aria-label="Move back to review"><UndoOutlined /></IconButton></Tooltip>}
        {(status === "approved" || status === "applied") && (
          <>
            <Tooltip title="Download resume PDF"><IconButton href={`/api/jobs/${j.id}/resume`} aria-label="Download resume PDF"><DownloadOutlined /></IconButton></Tooltip>
            <Button variant={status === "approved" ? "contained" : "outlined"} size="small" href={j.applyUrl} target="_blank" rel="noopener noreferrer" endIcon={<OpenInNewOutlined />}>Apply</Button>
          </>
        )}
        {status === "approved" && <Button size="small" onClick={() => onStatus(j.id, "applied")}>Applied</Button>}
      </Stack>
    </Box>
  );
}

function JobDrawer({ id, onClose, onStatus, notify }: { id: string | null; onClose: () => void; onStatus: (id: string, s: "shortlisted" | "dismissed") => void; notify: Notify }) {
  const t = useTheme();
  const [job, setJob] = React.useState<JobDetail | null>(null);

  React.useEffect(() => {
    setJob(null);
    if (!id) return;
    api<{ job: JobDetail }>(`/api/jobs/${id}`).then((r) => setJob(r.job)).catch((e) => notify(e.message, "error"));
  }, [id, notify]);

  const copyResume = async () => {
    if (!job?.tailored) return;
    await navigator.clipboard.writeText([job.tailored.summary, "", ...job.tailored.bullets.map((b) => `• ${b.text}`)].join("\n"));
    notify("Tailored resume copied", "success");
  };

  return (
    <Drawer anchor="right" open={Boolean(id)} onClose={onClose} slotProps={{ paper: { sx: { width: { xs: "100%", sm: 560 }, borderRadius: { sm: "16px 0 0 16px" } } } }}>
      <Box sx={{ p: 3 }}>
        <Stack direction="row" sx={{ alignItems: "flex-start", gap: 1 }}>
          <Box sx={{ flex: 1 }}>
            <Typography variant="h5">{job ? job.title : "Loading…"}</Typography>
            {job && <Typography variant="body2" color="text.secondary">{job.company} · {job.location || job.remote} · match {job.score}/100</Typography>}
          </Box>
          <IconButton aria-label="Close" onClick={onClose}><CloseOutlined /></IconButton>
        </Stack>
        {!job ? <Box sx={{ py: 4, textAlign: "center" }}><CircularProgress /></Box> : (
          <Stack spacing={3} sx={{ mt: 2 }}>
            <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
              <Button variant="outlined" href={job.url} target="_blank" rel="noopener noreferrer" endIcon={<OpenInNewOutlined />}>View posting</Button>
              {job.status === "new" && <Button variant="tonal" startIcon={<StarBorderOutlined />} onClick={() => onStatus(job.id, "shortlisted")}>Shortlist</Button>}
              {(job.status === "new" || job.status === "shortlisted") && <Button onClick={() => onStatus(job.id, "dismissed")}>Dismiss</Button>}
            </Stack>
            <Box>
              <Typography variant="h6" gutterBottom>Why it matches</Typography>
              {job.matchReasons.length ? <Box component="ul" sx={{ m: 0, pl: 3 }}>{job.matchReasons.map((r, i) => <li key={i}><Typography variant="body2">{r}</Typography></li>)}</Box> : <Typography variant="body2" color="text.secondary">No reasons recorded.</Typography>}
              {job.gaps.length > 0 && (<><Typography variant="subtitle2" sx={{ mt: 1.5 }}>Possible gaps</Typography><Box component="ul" sx={{ m: 0, pl: 3 }}>{job.gaps.map((g, i) => <li key={i}><Typography variant="body2">{g}</Typography></li>)}</Box></>)}
            </Box>
            <Divider />
            <Box>
              <Stack direction="row" sx={{ alignItems: "center", mb: 1 }}>
                <Typography variant="h6" sx={{ flex: 1 }}>Tailored resume</Typography>
                {job.tailored && <Button size="small" startIcon={<ContentCopyOutlined />} onClick={copyResume}>Copy</Button>}
              </Stack>
              {!job.tailored ? <Typography variant="body2" color="text.secondary">Not tailored. Your original resume is used for this job.</Typography> : (
                <Stack spacing={1.5}>
                  {job.tailored.serverFactCheck.length > 0 ? (
                    <Alert severity="warning"><AlertTitle>Check {job.tailored.serverFactCheck.length} item(s) before using</AlertTitle>Some wording couldn&apos;t be matched to your resume. Flagged bullets are marked.</Alert>
                  ) : (
                    <Alert severity="success">Every bullet traces back to a line in your resume.</Alert>
                  )}
                  {job.tailored.summary && <Typography variant="body2"><strong>Summary:</strong> {job.tailored.summary}</Typography>}
                  <Typography variant="caption" color="text.secondary">Green is reworded text; struck-through red is your original wording.</Typography>
                  {job.tailored.bullets.map((b, i) => {
                    const issues = job.tailored!.serverFactCheck.filter((x) => x.bullet === i);
                    return (
                      <Box key={i} sx={{ pl: 1.5, borderLeft: `3px solid ${b.flagged ? t.m3.error : t.m3.primary}` }}>
                        <Typography variant="body2">
                          {b.diff.map((p, k) => <Box component="span" key={k} sx={p.added ? { bgcolor: t.m3.tertiaryContainer, color: t.m3.onTertiaryContainer } : p.removed ? { bgcolor: t.m3.errorContainer, color: t.m3.onErrorContainer, textDecoration: "line-through" } : undefined}>{p.value}</Box>)}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">Source: resume line{b.sourceLines.length > 1 ? "s" : ""} {b.sourceLines.join(", ")}</Typography>
                        {issues.map((x, k) => <Typography key={k} variant="caption" component="p" sx={{ color: t.m3.error }}>⚠ {x.detail}</Typography>)}
                      </Box>
                    );
                  })}
                  {job.tailored.coverNote && (<><Typography variant="subtitle2">Cover note</Typography><Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{job.tailored.coverNote}</Typography></>)}
                </Stack>
              )}
            </Box>
            <Divider />
            <Box>
              <Typography variant="h6" gutterBottom>Job description</Typography>
              <Box sx={{ whiteSpace: "pre-wrap", maxHeight: 360, overflowY: "auto", fontSize: 13, bgcolor: t.m3.surfaceContainer, p: 2, borderRadius: 3 }}>{job.description || "No description provided by the source."}</Box>
              <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>Source: {job.source}. <Link href={job.url} target="_blank" rel="noopener noreferrer">Original listing</Link></Typography>
              <Button variant="outlined" href={`/api/jobs/${job.id}/resume`} startIcon={<DownloadOutlined />} sx={{ mt: 1.5 }}>{job.tailored ? "Download tailored resume (PDF)" : "Download resume (PDF)"}</Button>
            </Box>
          </Stack>
        )}
      </Box>
    </Drawer>
  );
}
