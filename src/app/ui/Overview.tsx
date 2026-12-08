"use client";

import * as React from "react";
import {
  Badge, Body1, Button, Caption1, Card, makeStyles, MessageBar, MessageBarBody, MessageBarTitle, Subtitle2, Table, TableBody, TableCell,
  TableHeader, TableHeaderCell, TableRow, Text, tokens,
} from "@fluentui/react-components";
import {
  SparkleRegular, StarRegular, CheckmarkCircleRegular, SendRegular, AddRegular, PlayRegular, CheckmarkRegular, CircleRegular,
} from "@fluentui/react-icons";
import { FilterCard, latestRun, type useFilterActions } from "./FiltersPage";
import { runLabel, STAGE_LABEL } from "./common";
import type { Me, Search } from "./types";

const useStyles = makeStyles({
  kpis: { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: tokens.spacingHorizontalL, marginBottom: tokens.spacingVerticalXL, "@media (max-width: 800px)": { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" } },
  kpi: { padding: tokens.spacingHorizontalL, display: "flex", flexDirection: "row", alignItems: "center", gap: tokens.spacingHorizontalM, cursor: "pointer" },
  kpiIcon: { fontSize: "28px", color: tokens.colorBrandForeground1, flexShrink: 0 },
  kpiNum: { fontSize: tokens.fontSizeHero700, fontWeight: tokens.fontWeightSemibold, lineHeight: tokens.lineHeightHero700 },
  section: { marginBottom: tokens.spacingVerticalXXL },
  sectionHead: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: tokens.spacingHorizontalM, marginBottom: tokens.spacingVerticalM, flexWrap: "wrap" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: tokens.spacingHorizontalL },
  tableWrap: { backgroundColor: tokens.colorNeutralBackground1, borderRadius: tokens.borderRadiusLarge, boxShadow: tokens.shadow4, overflowX: "auto" },
  steps: { padding: tokens.spacingHorizontalL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalS, marginBottom: tokens.spacingVerticalXL },
  step: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS },
  done: { color: tokens.colorPaletteGreenForeground1 },
  actions: { display: "flex", gap: tokens.spacingHorizontalS },
});

const statusColor = { queued: "informative", running: "brand", completed: "success", failed: "danger" } as const;

export function Overview({ me, view, actions, goJobs, goPage }: {
  me: Me; view: (x: Search) => Search; actions: ReturnType<typeof useFilterActions>;
  goJobs: (opts: { filterId?: string; searchId?: string; status?: string }) => void; goPage: (p: "profile" | "filters" | "extension") => void;
}) {
  const s = useStyles();
  const totals = Object.values(me.stats).reduce<Record<string, number>>((acc, st) => {
    for (const [k, v] of Object.entries(st)) acc[k] = (acc[k] ?? 0) + v;
    return acc;
  }, {});
  const setupDone = Boolean(me.resume) && me.filters.length > 0;

  return (
    <>
      {!me.ai && (
        <MessageBar intent="warning" style={{ marginBottom: 16 }}>
          <MessageBarBody>
            <MessageBarTitle>AI is off, so matching is rule-based</MessageBarTitle>
            JobPilot is matching on title, seniority and location rules, and can&apos;t write tailored resumes. Add a free Gemini key as GEMINI_API_KEY in Vercel and redeploy to turn on AI scoring and tailoring.
          </MessageBarBody>
        </MessageBar>
      )}

      {!setupDone && (
        <Card className={s.steps}>
          <Subtitle2>Get set up</Subtitle2>
          <div className={s.step}>
            {me.resume ? <CheckmarkRegular className={s.done} /> : <CircleRegular />}
            <Body1>Upload your resume</Body1>
            {!me.resume && <Button size="small" onClick={() => goPage("profile")}>Upload</Button>}
          </div>
          <div className={s.step}>
            {me.filters.length ? <CheckmarkRegular className={s.done} /> : <CircleRegular />}
            <Body1>Create a search filter (role, locations, seniority)</Body1>
            {!me.filters.length && <Button size="small" onClick={actions.create}>Create</Button>}
          </div>
          <div className={s.step}>
            <CircleRegular />
            <Body1>Optional: install the autofill extension</Body1>
            <Button size="small" appearance="subtle" onClick={() => goPage("extension")}>Set up</Button>
          </div>
        </Card>
      )}

      <div className={s.kpis}>
        {[
          { k: "new", label: "New matches", icon: <SparkleRegular className={s.kpiIcon} /> },
          { k: "shortlisted", label: "Shortlisted", icon: <StarRegular className={s.kpiIcon} /> },
          { k: "approved", label: "Ready to apply", icon: <CheckmarkCircleRegular className={s.kpiIcon} /> },
          { k: "applied", label: "Applied", icon: <SendRegular className={s.kpiIcon} /> },
        ].map((x) => (
          <Card key={x.k} className={s.kpi} onClick={() => goJobs({ status: x.k })} aria-label={`${x.label}: ${totals[x.k] ?? 0}`}>
            {x.icon}
            <div><div className={s.kpiNum}>{totals[x.k] ?? 0}</div><Caption1>{x.label}</Caption1></div>
          </Card>
        ))}
      </div>

      <section className={s.section}>
        <div className={s.sectionHead}>
          <Text as="h2" weight="semibold" size={500}>Your filters</Text>
          <div className={s.actions}>
            {me.filters.length > 1 && <Button icon={<PlayRegular />} disabled={actions.busyId === "all"} onClick={() => actions.run("all")}>Run all</Button>}
            <Button appearance="primary" icon={<AddRegular />} onClick={actions.create}>New filter</Button>
          </div>
        </div>
        {me.filters.length === 0 ? (
          <Body1>No filters yet. Create one to start finding jobs.</Body1>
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
                onView={() => goJobs({ filterId: f.id })}
                onClear={() => actions.clear(f)}
                onDelete={() => actions.del(f)}
              />
            ))}
          </div>
        )}
      </section>

      {me.searches.length > 0 && (
        <section className={s.section}>
          <div className={s.sectionHead}><Text as="h2" weight="semibold" size={500}>Search history</Text></div>
          <div className={s.tableWrap}>
            <Table aria-label="Search history" size="small">
              <TableHeader>
                <TableRow>
                  <TableHeaderCell>Filter</TableHeaderCell>
                  <TableHeaderCell>Started</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Jobs scanned</TableHeaderCell>
                  <TableHeaderCell>Matches</TableHeaderCell>
                  <TableHeaderCell>New</TableHeaderCell>
                  <TableHeaderCell />
                </TableRow>
              </TableHeader>
              <TableBody>
                {me.searches.slice(0, 15).map((raw) => {
                  const x = view(raw);
                  return (
                    <TableRow key={x.id}>
                      <TableCell>{x.filterName ?? "Search"}</TableCell>
                      <TableCell>{runLabel(x)}</TableCell>
                      <TableCell>
                        <Badge appearance="tint" color={statusColor[x.status]}>{x.status === "running" ? "searching" : x.status}</Badge>
                        {x.status === "running" && <Caption1 style={{ display: "block" }}>{STAGE_LABEL[x.stage ?? "profile"]}</Caption1>}
                        {x.status === "failed" && x.error && <Caption1 style={{ display: "block" }}>{x.error}</Caption1>}
                      </TableCell>
                      <TableCell>{x.stats.fetched ?? 0}</TableCell>
                      <TableCell>{x.stats.stored ?? (x.error ? "—" : 0)}</TableCell>
                      <TableCell>{x.stats.newJobs ?? "—"}</TableCell>
                      <TableCell>
                        {x.status === "completed" && (x.stats.stored ?? 0) > 0 && x.filterId && (
                          <Button size="small" appearance="subtle" onClick={() => goJobs({ filterId: x.filterId, searchId: x.id })}>View results</Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </section>
      )}
    </>
  );
}
