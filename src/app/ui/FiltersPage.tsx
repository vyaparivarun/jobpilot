"use client";

import * as React from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardActions from "@mui/material/CardActions";
import CardContent from "@mui/material/CardContent";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import ListItemIcon from "@mui/material/ListItemIcon";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import { useTheme } from "@mui/material/styles";
import AddOutlined from "@mui/icons-material/AddOutlined";
import PlayArrowOutlined from "@mui/icons-material/PlayArrowOutlined";
import MoreVertOutlined from "@mui/icons-material/MoreVertOutlined";
import EditOutlined from "@mui/icons-material/EditOutlined";
import DeleteOutlined from "@mui/icons-material/DeleteOutlined";
import CleaningServicesOutlined from "@mui/icons-material/CleaningServicesOutlined";
import FilterAltOutlined from "@mui/icons-material/FilterAltOutlined";
import { api } from "./api";
import { filterSummary, LABELS, runLabel, STAGE_LABEL, stageProgress } from "./common";
import type { Filter, Me, Notify, Preferences, Search } from "./types";

const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

export const BLANK: Preferences & { name: string } = {
  name: "", jobType: "full-time", function: "", seniority: "associate", locations: [], remote: "any", industries: [], targetCompanies: [], brief: "", excludeKeywords: [], dailyAutoSearch: true,
};

/** One filter: what it searches for, how its latest run went, how many jobs wait for review, and actions. */
export function FilterCard(props: {
  filter: Filter; stats: Record<string, number>; run?: Search; busy: boolean;
  onRun: () => void; onEdit: () => void; onView: () => void; onClear: () => void; onDelete: () => void;
}) {
  const t = useTheme();
  const { filter: f, stats, run } = props;
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const running = run && (run.status === "running" || run.status === "queued");
  const waiting = run?.nextRunAt && new Date(run.nextRunAt).getTime() > Date.now();
  const toReview = stats.new ?? 0;
  const missing = (run?.targets ?? []).filter((x) => !x.found);
  return (
    <Card sx={{ display: "flex", flexDirection: "column" }}>
      <CardContent sx={{ p: 2.5, pb: 1, flex: 1 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "flex-start" }}>
          <Box sx={{ width: 40, height: 40, borderRadius: 3, bgcolor: t.m3.primaryContainer, color: t.m3.onPrimaryContainer, display: "grid", placeItems: "center", flexShrink: 0 }}>
            <FilterAltOutlined fontSize="small" />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="h6" noWrap>{f.name}</Typography>
            <Typography variant="body2" color="text.secondary">{filterSummary(f)}</Typography>
          </Box>
          <IconButton aria-label={`More actions for ${f.name}`} onClick={(e) => setAnchor(e.currentTarget)} size="small"><MoreVertOutlined /></IconButton>
          <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
            <MenuItem onClick={() => { setAnchor(null); props.onEdit(); }}><ListItemIcon><EditOutlined fontSize="small" /></ListItemIcon>Edit filter</MenuItem>
            <MenuItem onClick={() => { setAnchor(null); props.onClear(); }}><ListItemIcon><CleaningServicesOutlined fontSize="small" /></ListItemIcon>Clear jobs not reviewed</MenuItem>
            <MenuItem onClick={() => { setAnchor(null); props.onDelete(); }}><ListItemIcon><DeleteOutlined fontSize="small" /></ListItemIcon>Delete filter</MenuItem>
          </Menu>
        </Stack>

        <Box sx={{ mt: 2 }}>
          {running && run ? (
            <>
              <Typography variant="body2" sx={{ mb: 1 }}>{waiting ? "Waiting for the free AI quota…" : `${STAGE_LABEL[run.stage ?? "profile"]} · ${run.stats.fetched ?? 0} jobs scanned`}</Typography>
              <LinearProgress variant="determinate" value={stageProgress(run) * 100} />
            </>
          ) : run?.status === "failed" ? (
            <Alert severity="error" variant="outlined">Last run failed: {run.error}</Alert>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {run ? `Last run ${runLabel(run)}: ${run.stats.stored ?? 0} matching jobs, ${run.stats.newJobs ?? 0} new` : "Not run yet"}
              {f.dailyAutoSearch ? " · runs every morning" : ""}
            </Typography>
          )}
          {missing.length > 0 && !running && (
            <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
              No public job board found for {missing.map((x) => x.name).join(", ")}.
            </Typography>
          )}
        </Box>
      </CardContent>
      <CardActions disableSpacing sx={{ px: 2.5, pb: 2.5, pt: 1, gap: 1, flexWrap: "wrap" }}>
        <Button variant="contained" onClick={props.onView} disabled={!toReview && !(stats.shortlisted || stats.approved)}>
          {toReview ? `Review ${toReview} job${toReview === 1 ? "" : "s"}` : "View jobs"}
        </Button>
        <Button variant="tonal" startIcon={running || props.busy ? <CircularProgress size={16} /> : <PlayArrowOutlined />} disabled={Boolean(running) || props.busy} onClick={props.onRun}>
          {running ? "Searching…" : "Run now"}
        </Button>
      </CardActions>
    </Card>
  );
}

export function FilterForm({ open, initial, onClose, onSaved, notify }: {
  open: boolean; initial: Filter | null; onClose: () => void; onSaved: (f: Filter, runNow: boolean) => void; notify: Notify;
}) {
  const t = useTheme();
  const fullScreen = useMediaQuery(t.breakpoints.down("sm"));
  const [p, setP] = React.useState({ ...BLANK });
  const [text, setText] = React.useState({ locations: "", industries: "", targetCompanies: "", excludeKeywords: "" });
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (!open) return;
    const v = { ...BLANK, ...(initial ?? {}) };
    setP(v);
    setText({ locations: v.locations.join(", "), industries: v.industries.join(", "), targetCompanies: v.targetCompanies.join(", "), excludeKeywords: v.excludeKeywords.join(", ") });
    setErrors({});
  }, [open, initial]);

  async function save(runNow: boolean) {
    setBusy(true);
    setErrors({});
    const body = {
      name: p.name, jobType: p.jobType, function: p.function, seniority: p.seniority, remote: p.remote, brief: p.brief, dailyAutoSearch: p.dailyAutoSearch,
      locations: list(text.locations), industries: list(text.industries), targetCompanies: list(text.targetCompanies), excludeKeywords: list(text.excludeKeywords),
    };
    try {
      if (initial) {
        const r = await api<{ filter: Filter; criteriaChanged: boolean; cleared: number }>(`/api/filters/${initial.id}`, { method: "PUT", json: body });
        notify(r.criteriaChanged && r.cleared ? `Saved. Removed ${r.cleared} jobs found with the old settings.` : "Filter saved", "success");
        onSaved(r.filter, runNow);
      } else {
        const r = await api<{ filter: Filter }>("/api/filters", { method: "POST", json: body });
        notify(`Filter "${r.filter.name}" created`, "success");
        onSaved(r.filter, runNow);
      }
    } catch (err) {
      const d = (err as { details?: { path: string; message: string }[] }).details;
      if (d) setErrors(Object.fromEntries(d.map((x) => [x.path.split(".")[0], x.message])));
      notify(err instanceof Error ? err.message : "Could not save", "error");
    } finally {
      setBusy(false);
    }
  }

  const grid2 = { display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 } as const;
  return (
    <Dialog open={open} onClose={onClose} fullScreen={fullScreen} maxWidth="md" fullWidth>
      <DialogTitle>{initial ? `Edit "${initial.name}"` : "New search filter"}</DialogTitle>
      <DialogContent>
        <DialogContentText variant="body2" sx={{ mb: 2 }}>
          JobPilot only keeps jobs that fit every setting below. Changing them later removes the jobs you haven&apos;t reviewed yet.
        </DialogContentText>
        <Stack component="form" spacing={2.5} onSubmit={(e) => { e.preventDefault(); void save(false); }} noValidate sx={{ pt: 1 }}>
          <TextField label="Filter name" required value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} error={Boolean(errors.name)} helperText={errors.name ?? 'e.g. "APM Delhi NCR" or "Remote PM"'} slotProps={{ htmlInput: { maxLength: 60 } }} />
          <Box sx={grid2}>
            <TextField label="Role / function" required value={p.function} onChange={(e) => setP({ ...p, function: e.target.value })} error={Boolean(errors.function)} helperText={errors.function ?? "Must appear in the job title, e.g. Product Management"} slotProps={{ htmlInput: { maxLength: 80 } }} />
            <TextField select label="Seniority" value={p.seniority} onChange={(e) => setP({ ...p, seniority: e.target.value as Preferences["seniority"] })} helperText="Roles well above or below are left out">
              {Object.entries(LABELS.SENIORITY).map(([k, v]) => <MenuItem key={k} value={k}>{v}</MenuItem>)}
            </TextField>
          </Box>
          <Box sx={grid2}>
            <TextField label="Locations" required value={text.locations} onChange={(e) => setText({ ...text, locations: e.target.value })} error={Boolean(errors.locations)} helperText={errors.locations ?? "Comma separated, up to 5. Noida also covers Delhi NCR."} placeholder="Noida, Gurugram" />
            <TextField select label="Job type" value={p.jobType} onChange={(e) => setP({ ...p, jobType: e.target.value as Preferences["jobType"] })}>
              {Object.entries(LABELS.JOB_TYPE).map(([k, v]) => <MenuItem key={k} value={k}>{v}</MenuItem>)}
            </TextField>
          </Box>
          <Box>
            <Typography variant="subtitle2" gutterBottom>Work mode</Typography>
            <ToggleButtonGroup exclusive value={p.remote} onChange={(_, v) => v && setP({ ...p, remote: v })} size="small" aria-label="Work mode">
              {Object.entries(LABELS.MODE_SHORT).map(([k, v]) => <ToggleButton key={k} value={k}>{v}</ToggleButton>)}
            </ToggleButtonGroup>
            <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.5 }}>
              Remote jobs count only if they are open to your country. &quot;Remote, US only&quot; is left out for India.
            </Typography>
          </Box>
          <TextField label="Target companies" value={text.targetCompanies} onChange={(e) => setText({ ...text, targetCompanies: e.target.value })} error={Boolean(errors.targetCompanies)} helperText={errors.targetCompanies ?? "Optional, up to 25. JobPilot looks up each company's own job board and searches it first."} placeholder="Amazon, Razorpay, Zomato" />
          <Box sx={grid2}>
            <TextField label="Industries" value={text.industries} onChange={(e) => setText({ ...text, industries: e.target.value })} helperText="Optional" placeholder="Fintech, E-commerce" />
            <TextField label="Leave out jobs mentioning" value={text.excludeKeywords} onChange={(e) => setText({ ...text, excludeKeywords: e.target.value })} helperText="Optional" placeholder="Night shift" />
          </Box>
          <TextField label="Describe the job in one line" multiline minRows={2} value={p.brief} onChange={(e) => setP({ ...p, brief: e.target.value })} helperText="Optional. Used by the AI agents when AI is on." slotProps={{ htmlInput: { maxLength: 500 } }} />
          <FormControlLabel control={<Switch checked={p.dailyAutoSearch} onChange={(e) => setP({ ...p, dailyAutoSearch: e.target.checked })} />} label="Run this filter automatically every morning" />
          <button type="submit" hidden />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="outlined" disabled={busy} onClick={() => save(false)}>Save</Button>
        <Button variant="contained" startIcon={<PlayArrowOutlined />} disabled={busy} onClick={() => save(true)}>{busy ? "Saving…" : "Save and run"}</Button>
      </DialogActions>
    </Dialog>
  );
}

/** Filter actions and dialogs, shared by the Home and Filters pages. */
export function useFilterActions(me: Me, reload: () => Promise<void>, notify: Notify) {
  const [editing, setEditing] = React.useState<Filter | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [confirm, setConfirm] = React.useState<null | { kind: "delete" | "clear"; filter: Filter }>(null);

  const run = React.useCallback(async (filterId: string | "all") => {
    if (!me.resume) return notify("Upload your resume first (Profile).", "error");
    setBusyId(filterId);
    try {
      await api("/api/searches", { method: "POST", json: filterId === "all" ? { all: true } : { filterId } });
      await reload();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not start the search", "error");
    } finally {
      setBusyId(null);
    }
  }, [me.resume, reload, notify]);

  const dialogs = (
    <>
      <FilterForm
        open={formOpen}
        initial={editing}
        onClose={() => setFormOpen(false)}
        notify={notify}
        onSaved={async (f, runNow) => {
          setFormOpen(false);
          await reload();
          if (runNow) await run(f.id);
        }}
      />
      <Dialog open={Boolean(confirm)} onClose={() => setConfirm(null)} maxWidth="xs">
        <DialogTitle>{confirm?.kind === "delete" ? `Delete "${confirm.filter.name}"?` : `Clear "${confirm?.filter.name}"?`}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {confirm?.kind === "delete"
              ? "The filter, its search history and the jobs you haven't approved are removed. Approved and applied jobs stay."
              : "Jobs you haven't reviewed (and dismissed ones) are removed, so the next run starts clean. Shortlisted, approved and applied jobs stay."}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirm(null)}>Cancel</Button>
          <Button
            color="error"
            onClick={async () => {
              const c = confirm!;
              setConfirm(null);
              try {
                if (c.kind === "delete") {
                  await api(`/api/filters/${c.filter.id}`, { method: "DELETE" });
                  notify(`Deleted "${c.filter.name}"`, "success");
                } else {
                  const r = await api<{ cleared: number }>(`/api/filters/${c.filter.id}/clear`, { method: "POST" });
                  notify(`Removed ${r.cleared} jobs`, "success");
                }
                await reload();
              } catch (e) {
                notify(e instanceof Error ? e.message : "Failed", "error");
              }
            }}
          >
            {confirm?.kind === "delete" ? "Delete" : "Clear"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );

  return {
    run,
    busyId,
    create: () => { setEditing(null); setFormOpen(true); },
    edit: (f: Filter) => { setEditing(f); setFormOpen(true); },
    del: (f: Filter) => setConfirm({ kind: "delete", filter: f }),
    clear: (f: Filter) => setConfirm({ kind: "clear", filter: f }),
    dialogs,
  };
}

export function latestRun(me: Me, f: Filter, view: (x: Search) => Search) {
  const r = me.searches.find((x) => x.filterId === f.id);
  return r ? view(r) : undefined;
}

export function FilterGrid({ me, view, actions, onView }: { me: Me; view: (x: Search) => Search; actions: ReturnType<typeof useFilterActions>; onView: (filterId: string) => void }) {
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 2 }}>
      {me.filters.map((f) => (
        <FilterCard
          key={f.id}
          filter={f}
          stats={me.stats[f.id] ?? {}}
          run={latestRun(me, f, view)}
          busy={actions.busyId === f.id || actions.busyId === "all"}
          onRun={() => actions.run(f.id)}
          onEdit={() => actions.edit(f)}
          onView={() => onView(f.id)}
          onClear={() => actions.clear(f)}
          onDelete={() => actions.del(f)}
        />
      ))}
    </Box>
  );
}

export function FiltersPage({ me, view, onViewJobs, actions }: { me: Me; view: (x: Search) => Search; onViewJobs: (filterId: string) => void; actions: ReturnType<typeof useFilterActions> }) {
  const t = useTheme();
  return (
    <>
      <Stack direction="row" spacing={1} sx={{ mb: 3, justifyContent: "flex-end" }}>
        {me.filters.length > 1 && <Button variant="outlined" startIcon={<PlayArrowOutlined />} disabled={actions.busyId === "all"} onClick={() => actions.run("all")}>Run all</Button>}
        <Button variant="contained" startIcon={<AddOutlined />} onClick={actions.create}>New filter</Button>
      </Stack>
      {me.filters.length === 0 ? (
        <Card sx={{ p: 5, textAlign: "center" }}>
          <FilterAltOutlined sx={{ fontSize: 40, color: t.m3.primary }} />
          <Typography variant="h6" sx={{ mt: 1 }}>No filters yet</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 480, mx: "auto", my: 1.5 }}>
            A filter is one kind of job you want, for example &quot;APM in Delhi NCR&quot;. JobPilot searches for it and keeps its jobs together.
          </Typography>
          <Button variant="contained" startIcon={<AddOutlined />} onClick={actions.create}>Create your first filter</Button>
        </Card>
      ) : (
        <FilterGrid me={me} view={view} actions={actions} onView={onViewJobs} />
      )}
    </>
  );
}
