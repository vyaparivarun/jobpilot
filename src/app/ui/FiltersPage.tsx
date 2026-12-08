"use client";

import * as React from "react";
import {
  Badge, Body1, Button, Caption1, Card, CardHeader, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle,
  DrawerBody, DrawerFooter, DrawerHeader, DrawerHeaderTitle, Dropdown, Field, Input, makeStyles, Menu, MenuItem, MenuList, MenuPopover,
  MenuTrigger, MessageBar, MessageBarBody, Option, OverlayDrawer, ProgressBar, Radio, RadioGroup, Spinner, Subtitle2, Switch, Text, Textarea, tokens,
} from "@fluentui/react-components";
import {
  AddRegular, DismissRegular, EditRegular, DeleteRegular, MoreHorizontalRegular, PlayRegular, FilterRegular, BroomRegular, BriefcaseRegular,
} from "@fluentui/react-icons";
import { api } from "./api";
import { filterChips, LABELS, runLabel, STAGE_LABEL, stageProgress, timeAgo } from "./common";
import type { Filter, Me, Notify, Preferences, Search } from "./types";

const useStyles = makeStyles({
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: tokens.spacingHorizontalL },
  card: { padding: tokens.spacingHorizontalL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalS },
  chips: { display: "flex", flexWrap: "wrap", gap: tokens.spacingHorizontalXS },
  counts: { display: "flex", gap: tokens.spacingHorizontalL, flexWrap: "wrap" },
  count: { display: "flex", flexDirection: "column" },
  num: { fontSize: tokens.fontSizeBase500, fontWeight: tokens.fontWeightSemibold, lineHeight: tokens.lineHeightBase500 },
  actions: { display: "flex", gap: tokens.spacingHorizontalS, alignItems: "center", flexWrap: "wrap", marginTop: "auto" },
  row: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: tokens.spacingHorizontalM, "@media (max-width: 600px)": { gridTemplateColumns: "1fr" } },
  form: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL },
  head: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: tokens.spacingHorizontalM, flexWrap: "wrap", marginBottom: tokens.spacingVerticalL },
  empty: { padding: tokens.spacingHorizontalXXL, display: "flex", flexDirection: "column", alignItems: "center", gap: tokens.spacingVerticalM, textAlign: "center" },
});

const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

export const BLANK: Preferences & { name: string } = {
  name: "", jobType: "full-time", function: "", seniority: "associate", locations: [], remote: "any", industries: [], targetCompanies: [], brief: "", excludeKeywords: [], dailyAutoSearch: true,
};

/** One filter as a card: what it searches for, its latest run, its job counts and actions. */
export function FilterCard(props: {
  filter: Filter; stats: Record<string, number>; run?: Search; busy: boolean;
  onRun: () => void; onEdit: () => void; onView: () => void; onClear: () => void; onDelete: () => void;
}) {
  const s = useStyles();
  const { filter: f, stats, run } = props;
  const running = run && (run.status === "running" || run.status === "queued");
  const waiting = run?.nextRunAt && new Date(run.nextRunAt).getTime() > Date.now();
  return (
    <Card className={s.card}>
      <CardHeader
        image={<FilterRegular fontSize={22} />}
        header={<Subtitle2>{f.name}</Subtitle2>}
        description={<Caption1>{running ? "Searching now" : `Last run ${timeAgo(f.lastRunAt)}`}{f.dailyAutoSearch ? " · runs daily" : ""}</Caption1>}
        action={
          <Menu>
            <MenuTrigger disableButtonEnhancement><Button appearance="subtle" icon={<MoreHorizontalRegular />} aria-label={`More actions for ${f.name}`} /></MenuTrigger>
            <MenuPopover>
              <MenuList>
                <MenuItem icon={<EditRegular />} onClick={props.onEdit}>Edit filter</MenuItem>
                <MenuItem icon={<BroomRegular />} onClick={props.onClear}>Clear unreviewed matches</MenuItem>
                <MenuItem icon={<DeleteRegular />} onClick={props.onDelete}>Delete filter</MenuItem>
              </MenuList>
            </MenuPopover>
          </Menu>
        }
      />
      <div className={s.chips}>{filterChips(f).map((c) => <Badge key={c} appearance="tint" color="informative" shape="rounded">{c}</Badge>)}</div>
      {running && run ? (
        <Field label={STAGE_LABEL[run.stage ?? "profile"]} hint={waiting ? "Waiting for the free AI quota, then continuing." : `${run.stats.fetched ?? 0} jobs scanned`}>
          <ProgressBar value={stageProgress(run)} />
        </Field>
      ) : run?.status === "failed" ? (
        <MessageBar intent="error"><MessageBarBody>Last run failed: {run.error}</MessageBarBody></MessageBar>
      ) : run?.status === "completed" ? (
        <Caption1>Last run {runLabel(run)}: {run.stats.stored ?? 0} matches, {run.stats.newJobs ?? 0} new</Caption1>
      ) : null}
      <div className={s.counts}>
        {[["New", stats.new], ["Shortlisted", stats.shortlisted], ["Approved", stats.approved], ["Applied", stats.applied]].map(([k, v]) => (
          <div key={k as string} className={s.count}><span className={s.num}>{(v as number) ?? 0}</span><Caption1>{k}</Caption1></div>
        ))}
      </div>
      <div className={s.actions}>
        <Button appearance="primary" icon={running || props.busy ? <Spinner size="tiny" /> : <PlayRegular />} disabled={Boolean(running) || props.busy} onClick={props.onRun}>
          {running ? "Searching…" : "Run search"}
        </Button>
        <Button icon={<BriefcaseRegular />} onClick={props.onView}>View jobs</Button>
      </div>
    </Card>
  );
}

export function FilterForm({ open, initial, onClose, onSaved, notify }: {
  open: boolean; initial: Filter | null; onClose: () => void; onSaved: (f: Filter, runNow: boolean) => void; notify: Notify;
}) {
  const s = useStyles();
  const start = initial ?? BLANK;
  const [p, setP] = React.useState({ ...BLANK, ...start });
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
        notify(r.criteriaChanged && r.cleared ? `Filter saved. Cleared ${r.cleared} matches found with the old settings.` : "Filter saved", "success");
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

  return (
    <OverlayDrawer open={open} onOpenChange={(_, d) => !d.open && onClose()} position="end" size="medium">
      <DrawerHeader>
        <DrawerHeaderTitle action={<Button appearance="subtle" aria-label="Close" icon={<DismissRegular />} onClick={onClose} />}>
          {initial ? `Edit "${initial.name}"` : "New search filter"}
        </DrawerHeaderTitle>
        <Caption1>Each filter keeps its own list of jobs. Changing what a filter searches for clears the matches you have not reviewed yet.</Caption1>
      </DrawerHeader>
      <DrawerBody>
        <form className={s.form} onSubmit={(e) => { e.preventDefault(); void save(false); }} noValidate>
          <Field label="Filter name" required validationMessage={errors.name} hint='e.g. "APM Delhi NCR" or "Remote PM"'>
            <Input value={p.name} maxLength={60} onChange={(_, d) => setP({ ...p, name: d.value })} />
          </Field>
          <div className={s.row}>
            <Field label="Function" required validationMessage={errors.function} hint="e.g. Product Management">
              <Input value={p.function} maxLength={80} onChange={(_, d) => setP({ ...p, function: d.value })} />
            </Field>
            <Field label="Seniority">
              <Dropdown value={LABELS.SENIORITY[p.seniority]} selectedOptions={[p.seniority]} onOptionSelect={(_, d) => d.optionValue && setP({ ...p, seniority: d.optionValue as Preferences["seniority"] })}>
                {Object.entries(LABELS.SENIORITY).map(([k, v]) => <Option key={k} value={k}>{v}</Option>)}
              </Dropdown>
            </Field>
          </div>
          <div className={s.row}>
            <Field label="Locations" required validationMessage={errors.locations} hint="Comma separated, up to 5. Noida also covers Delhi NCR.">
              <Input value={text.locations} onChange={(_, d) => setText({ ...text, locations: d.value })} placeholder="Noida, Gurugram" />
            </Field>
            <Field label="Job type">
              <Dropdown value={LABELS.JOB_TYPE[p.jobType]} selectedOptions={[p.jobType]} onOptionSelect={(_, d) => d.optionValue && setP({ ...p, jobType: d.optionValue as Preferences["jobType"] })}>
                {Object.entries(LABELS.JOB_TYPE).map(([k, v]) => <Option key={k} value={k}>{v}</Option>)}
              </Dropdown>
            </Field>
          </div>
          <Field label="Work mode" hint="Remote jobs only show if they are open to your country.">
            <RadioGroup layout="horizontal" value={p.remote} onChange={(_, d) => setP({ ...p, remote: d.value as Preferences["remote"] })}>
              <Radio value="any" label="Any" />
              <Radio value="remote" label="Remote only" />
              <Radio value="hybrid" label="Hybrid" />
              <Radio value="onsite" label="On-site" />
            </RadioGroup>
          </Field>
          <Field label="Describe the job in one line" hint="Optional. Helps the AI agents when an AI key is set." validationMessage={errors.brief}>
            <Textarea value={p.brief} maxLength={500} resize="vertical" onChange={(_, d) => setP({ ...p, brief: d.value })} />
          </Field>
          <Field label="Target companies" hint="Optional, up to 25. Their career pages are checked first." validationMessage={errors.targetCompanies}>
            <Input value={text.targetCompanies} onChange={(_, d) => setText({ ...text, targetCompanies: d.value })} placeholder="Groww, Razorpay, Zomato" />
          </Field>
          <div className={s.row}>
            <Field label="Industries" hint="Optional" validationMessage={errors.industries}>
              <Input value={text.industries} onChange={(_, d) => setText({ ...text, industries: d.value })} placeholder="Fintech, E-commerce" />
            </Field>
            <Field label="Exclude roles mentioning" hint="Optional" validationMessage={errors.excludeKeywords}>
              <Input value={text.excludeKeywords} onChange={(_, d) => setText({ ...text, excludeKeywords: d.value })} placeholder="Night shift" />
            </Field>
          </div>
          <Switch checked={p.dailyAutoSearch} onChange={(_, d) => setP({ ...p, dailyAutoSearch: d.checked })} label="Run this filter automatically every morning" />
          <button type="submit" hidden />
        </form>
      </DrawerBody>
      <DrawerFooter>
        <Button appearance="primary" icon={<PlayRegular />} disabled={busy} onClick={() => save(true)}>{busy ? "Saving…" : "Save and run"}</Button>
        <Button disabled={busy} onClick={() => save(false)}>Save</Button>
        <Button appearance="subtle" onClick={onClose}>Cancel</Button>
      </DrawerFooter>
    </OverlayDrawer>
  );
}

/** Filter actions shared by the Overview and Filters pages. */
export function useFilterActions(me: Me, reload: () => Promise<void>, notify: Notify) {
  const [editing, setEditing] = React.useState<Filter | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [confirm, setConfirm] = React.useState<null | { kind: "delete" | "clear"; filter: Filter }>(null);

  const run = React.useCallback(async (filterId: string | "all") => {
    if (!me.resume) return notify("Upload your resume first (Resume & profile).", "error");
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
      <Dialog open={Boolean(confirm)} onOpenChange={(_, d) => !d.open && setConfirm(null)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>{confirm?.kind === "delete" ? `Delete "${confirm.filter.name}"?` : `Clear matches for "${confirm?.filter.name}"?`}</DialogTitle>
            <DialogContent>
              <Body1>
                {confirm?.kind === "delete"
                  ? "The filter, its search history and its unreviewed, shortlisted and dismissed jobs are removed. Approved and applied jobs stay in your lists."
                  : "New and dismissed matches for this filter are removed so the next run starts clean. Shortlisted, approved and applied jobs stay."}
              </Body1>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setConfirm(null)}>Cancel</Button>
              <Button
                appearance="primary"
                onClick={async () => {
                  const c = confirm!;
                  setConfirm(null);
                  try {
                    if (c.kind === "delete") {
                      await api(`/api/filters/${c.filter.id}`, { method: "DELETE" });
                      notify(`Deleted "${c.filter.name}"`, "success");
                    } else {
                      const r = await api<{ cleared: number }>(`/api/filters/${c.filter.id}/clear`, { method: "POST" });
                      notify(`Cleared ${r.cleared} matches`, "success");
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
          </DialogBody>
        </DialogSurface>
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

export function FiltersPage({ me, view, onViewJobs, actions }: {
  me: Me; view: (x: Search) => Search; onViewJobs: (filterId: string) => void;
  actions: ReturnType<typeof useFilterActions>;
}) {
  const s = useStyles();
  return (
    <>
      <div className={s.head}>
        <Body1>Save one filter per kind of job you want, for example one for Delhi NCR and one for remote roles.</Body1>
        <div className={s.actions} style={{ marginTop: 0 }}>
          {me.filters.length > 1 && <Button icon={<PlayRegular />} disabled={actions.busyId === "all"} onClick={() => actions.run("all")}>Run all</Button>}
          <Button appearance="primary" icon={<AddRegular />} onClick={actions.create}>New filter</Button>
        </div>
      </div>
      {me.filters.length === 0 ? (
        <Card className={s.empty}>
          <FilterRegular fontSize={40} />
          <Text weight="semibold" size={400}>No filters yet</Text>
          <Body1>Create a filter with the role, locations and seniority you want. JobPilot searches job boards for it and keeps the matches together.</Body1>
          <Button appearance="primary" icon={<AddRegular />} onClick={actions.create}>Create your first filter</Button>
        </Card>
      ) : (
        <div className={s.grid}>
          {me.filters.map((f) => (
            <FilterCard
              key={f.id}
              filter={f}
              stats={me.stats[f.id] ?? {}}
              run={latestRun(me, f, view)}
              busy={actions.busyId === f.id || actions.busyId === "all"}
              onRun={() => actions.run(f.id)}
              onEdit={() => actions.edit(f)}
              onView={() => onViewJobs(f.id)}
              onClear={() => actions.clear(f)}
              onDelete={() => actions.del(f)}
            />
          ))}
        </div>
      )}
    </>
  );
}
