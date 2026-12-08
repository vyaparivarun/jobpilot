"use client";

import * as React from "react";
import {
  Accordion, AccordionHeader, AccordionItem, AccordionPanel, Badge, Button, Caption1, Card, CardHeader, Dropdown, Field, Input,
  makeStyles, MessageBar, Switch, MessageBarBody, Option, ProgressBar, Radio, RadioGroup, Spinner, Text, Textarea, tokens, Body1,
} from "@fluentui/react-components";
import { DocumentPdfRegular, ArrowUploadRegular, SearchSparkleRegular, SaveRegular } from "@fluentui/react-icons";
import { api } from "./api";
import type { Me, Preferences, Search } from "./types";
import { ApplicantProfileCard, ExtensionCard } from "./ApplyTools";

const useStyles = makeStyles({
  grid: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.4fr)", gap: tokens.spacingHorizontalXL, "@media (max-width: 900px)": { gridTemplateColumns: "1fr" } },
  col: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXL },
  card: { padding: tokens.spacingHorizontalXL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM },
  row: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: tokens.spacingHorizontalM, "@media (max-width: 600px)": { gridTemplateColumns: "1fr" } },
  lines: { maxHeight: "260px", overflowY: "auto", margin: 0, paddingLeft: tokens.spacingHorizontalXL, fontSize: tokens.fontSizeBase200 },
  searchRow: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: tokens.spacingHorizontalS, padding: `${tokens.spacingVerticalXS} 0`, borderBottom: `1px solid ${tokens.colorNeutralStroke3}` },
  actions: { display: "flex", gap: tokens.spacingHorizontalS, alignItems: "center", flexWrap: "wrap" },
});

const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const statusColor = { queued: "informative", running: "brand", completed: "success", failed: "danger" } as const;

export function ProfileTab({ me, reload, notify }: { me: Me; reload: () => Promise<void>; notify: (m: string, intent?: "success" | "error") => void }) {
  const s = useStyles();
  return (
    <div className={s.grid}>
      <div className={s.col}>
        <ResumeCard me={me} reload={reload} notify={notify} />
        <SearchCard me={me} reload={reload} notify={notify} />
      </div>
      <div className={s.col}>
        <PreferencesCard initial={me.preferences} reload={reload} notify={notify} />
        <ApplicantProfileCard notify={notify} />
        <ExtensionCard notify={notify} />
      </div>
    </div>
  );
}

function ResumeCard({ me, reload, notify }: { me: Me; reload: () => Promise<void>; notify: (m: string, i?: "success" | "error") => void }) {
  const s = useStyles();
  const input = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("Resume must be 5 MB or smaller");
      const fd = new FormData();
      fd.append("resume", file);
      await api("/api/resume", { method: "POST", body: fd });
      notify("Resume uploaded and parsed", "success");
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <Card className={s.card}>
      <CardHeader image={<DocumentPdfRegular fontSize={24} />} header={<Text weight="semibold">Resume</Text>} description={<Caption1>PDF, up to 5 MB. Stored encrypted.</Caption1>} />
      {me.resume ? (
        <Body1>
          <strong>{me.resume.fileName}</strong> · {me.resume.lineCount} facts extracted · uploaded {new Date(me.resume.uploadedAt).toLocaleDateString()}
        </Body1>
      ) : (
        <Body1>No resume yet. Upload one to start.</Body1>
      )}
      {error && <MessageBar intent="error"><MessageBarBody>{error}</MessageBarBody></MessageBar>}
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} aria-label="Resume PDF" />
      <div className={s.actions}>
        <Button appearance={me.resume ? "secondary" : "primary"} icon={busy ? <Spinner size="tiny" /> : <ArrowUploadRegular />} disabled={busy} onClick={() => input.current?.click()}>
          {me.resume ? "Replace resume" : "Upload resume"}
        </Button>
        {me.resume && <Button as="a" href="/api/resume" appearance="subtle">Download</Button>}
      </div>
      {me.resume && (
        <Accordion collapsible>
          <AccordionItem value="facts">
            <AccordionHeader size="small">What we read from your resume</AccordionHeader>
            <AccordionPanel>
              <Caption1>Tailored resumes can only use these facts. If something is missing or wrong, fix your PDF and upload again.</Caption1>
              <ol className={s.lines} start={0}>
                {me.resume.lines.map((l, i) => <li key={i}>{l}</li>)}
              </ol>
            </AccordionPanel>
          </AccordionItem>
        </Accordion>
      )}
    </Card>
  );
}

const STAGE_LABEL: Record<string, string> = {
  profile: "Resume Analyst is reading your resume",
  plan: "Search Strategist is planning queries",
  fetch: "Collecting jobs from public job boards",
  rank: "Match Analyst is scoring jobs",
  tailor: "Resume Tailor and Fact Checker are drafting",
  finalize: "Wrapping up",
};
const STAGE_ORDER = ["profile", "plan", "fetch", "rank", "tailor", "finalize"];

function stageProgress(x: Search) {
  const i = Math.max(0, STAGE_ORDER.indexOf(x.stage ?? "profile"));
  if (x.stage === "fetch" && x.stats.requests) return (2 + Math.min(1, (x.stats.fetchedRequests ?? 0) / x.stats.requests)) / STAGE_ORDER.length;
  return i / STAGE_ORDER.length;
}

function SearchCard({ me, reload, notify }: { me: Me; reload: () => Promise<void>; notify: (m: string, i?: "success" | "error") => void }) {
  const s = useStyles();
  const [busy, setBusy] = React.useState(false);
  const ready = Boolean(me.resume && me.preferences);
  const active = me.searches.find((x) => x.status === "queued" || x.status === "running");
  const [live, setLive] = React.useState<Search | null>(null);
  const activeId = active?.id;

  // Drives the in-app agent pipeline: each call runs one short, resumable slice on the server.
  React.useEffect(() => {
    if (!activeId) return;
    let stopped = false;
    let failures = 0;
    (async () => {
      while (!stopped) {
        try {
          const r = await api<{ search: Search & { advanced: boolean } }>(`/api/searches/${activeId}/step`, { method: "POST" });
          failures = 0;
          setLive(r.search);
          if (r.search.status !== "running") {
            await reload();
            if (r.search.status === "completed") notify(`Search finished: ${r.search.stats.stored ?? 0} jobs ranked, ${r.search.stats.tailored ?? 0} tailored drafts.`, "success");
            break;
          }
          const wait = r.search.nextRunAt ? Math.max(2_000, new Date(r.search.nextRunAt).getTime() - Date.now()) : r.search.advanced ? 500 : 4_000;
          await new Promise((res) => setTimeout(res, Math.min(wait, 60_000)));
        } catch {
          failures++;
          if (failures >= 5) break;
          await new Promise((res) => setTimeout(res, 5_000 * failures));
        }
      }
    })();
    return () => {
      stopped = true;
    };
  }, [activeId, reload, notify]);

  async function start() {
    setBusy(true);
    try {
      await api("/api/searches", { method: "POST" });
      notify("Search started. Keep this tab open; it usually takes a few minutes.", "success");
      await reload();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not start search", "error");
    } finally {
      setBusy(false);
    }
  }

  const shown = live && live.id === activeId ? live : active;
  const waiting = shown?.nextRunAt && new Date(shown.nextRunAt).getTime() > Date.now();

  return (
    <Card className={s.card}>
      <CardHeader image={<SearchSparkleRegular fontSize={24} />} header={<Text weight="semibold">Job search</Text>} description={<Caption1>Up to 6 runs a day.</Caption1>} />
      {!ready && <MessageBar intent="info"><MessageBarBody>Upload your resume and save your preferences to start searching.</MessageBarBody></MessageBar>}
      <div className={s.actions}>
        <Button appearance="primary" icon={busy || active ? <Spinner size="tiny" /> : <SearchSparkleRegular />} disabled={!ready || busy || Boolean(active)} onClick={start}>
          {active ? "Searching…" : "Find jobs now"}
        </Button>
      </div>
      {shown && (
        <Field
          label={STAGE_LABEL[shown.stage ?? "profile"] ?? "Working"}
          hint={waiting ? "Waiting for the free AI quota to refresh, then continuing automatically." : `${shown.stats.fetched ?? 0} jobs seen so far. Keep this tab open.`}
        >
          <ProgressBar value={stageProgress(shown)} />
        </Field>
      )}
      {me.searches.length > 0 && (
        <div role="list" aria-label="Recent searches">
          {me.searches.map((x: Search) => (
            <div role="listitem" key={x.id} className={s.searchRow}>
              <Caption1>{new Date(x.createdAt).toLocaleString()}</Caption1>
              <Caption1>{x.stats?.stored != null ? `${x.stats.stored} jobs${x.stats.tailored ? `, ${x.stats.tailored} tailored` : ""}` : x.error ?? ""}</Caption1>
              <Badge appearance="tint" color={statusColor[x.status]}>{x.status}</Badge>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function PreferencesCard({ initial, reload, notify }: { initial: Preferences | null; reload: () => Promise<void>; notify: (m: string, i?: "success" | "error") => void }) {
  const s = useStyles();
  const [p, setP] = React.useState<Preferences>(
    initial ?? { jobType: "full-time", function: "", seniority: "associate", locations: [], remote: "any", industries: [], targetCompanies: [], brief: "", excludeKeywords: [], dailyAutoSearch: true },
  );
  const [text, setText] = React.useState({
    locations: p.locations.join(", "),
    industries: p.industries.join(", "),
    targetCompanies: p.targetCompanies.join(", "),
    excludeKeywords: p.excludeKeywords.join(", "),
  });
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    const body = { ...p, locations: list(text.locations), industries: list(text.industries), targetCompanies: list(text.targetCompanies), excludeKeywords: list(text.excludeKeywords) };
    try {
      await api("/api/preferences", { method: "PUT", json: body });
      notify("Preferences saved", "success");
      await reload();
    } catch (err) {
      const d = (err as { details?: { path: string; message: string }[] }).details;
      if (d) setErrors(Object.fromEntries(d.map((x) => [x.path.split(".")[0], x.message])));
      notify(err instanceof Error ? err.message : "Could not save", "error");
    } finally {
      setBusy(false);
    }
  }

  const labels = { "full-time": "Full-time", "part-time": "Part-time", contract: "Contract", internship: "Internship" } as const;
  const sen = { entry: "Entry level", associate: "Associate", mid: "Mid level", senior: "Senior", lead: "Lead / Principal" } as const;

  return (
    <Card className={s.card}>
      <CardHeader header={<Text weight="semibold">What are you looking for?</Text>} description={<Caption1>The agents use this to search and rank roles.</Caption1>} />
      <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 16 }} noValidate>
        <Field label="Describe the job you want in one line" hint='e.g. "APM role in a consumer tech or fintech company, Delhi NCR or remote"' validationMessage={errors.brief}>
          <Textarea value={p.brief} maxLength={500} resize="vertical" onChange={(_, d) => setP({ ...p, brief: d.value })} />
        </Field>
        <div className={s.row}>
          <Field label="Function" required validationMessage={errors.function} hint="e.g. Product Management">
            <Input value={p.function} maxLength={80} onChange={(_, d) => setP({ ...p, function: d.value })} />
          </Field>
          <Field label="Job type" required>
            <Dropdown value={labels[p.jobType]} selectedOptions={[p.jobType]} onOptionSelect={(_, d) => d.optionValue && setP({ ...p, jobType: d.optionValue as Preferences["jobType"] })}>
              {Object.entries(labels).map(([k, v]) => <Option key={k} value={k}>{v}</Option>)}
            </Dropdown>
          </Field>
        </div>
        <div className={s.row}>
          <Field label="Seniority">
            <Dropdown value={sen[p.seniority]} selectedOptions={[p.seniority]} onOptionSelect={(_, d) => d.optionValue && setP({ ...p, seniority: d.optionValue as Preferences["seniority"] })}>
              {Object.entries(sen).map(([k, v]) => <Option key={k} value={k}>{v}</Option>)}
            </Dropdown>
          </Field>
          <Field label="Locations" required validationMessage={errors.locations} hint="Comma separated, up to 5">
            <Input value={text.locations} onChange={(_, d) => setText({ ...text, locations: d.value })} placeholder="Delhi, Gurugram, Noida" />
          </Field>
        </div>
        <Field label="Work mode">
          <RadioGroup layout="horizontal" value={p.remote} onChange={(_, d) => setP({ ...p, remote: d.value as Preferences["remote"] })}>
            <Radio value="any" label="Any" />
            <Radio value="remote" label="Remote only" />
            <Radio value="hybrid" label="Hybrid" />
            <Radio value="onsite" label="On-site" />
          </RadioGroup>
        </Field>
        <Field label="Target industries" hint="Optional, comma separated" validationMessage={errors.industries}>
          <Input value={text.industries} onChange={(_, d) => setText({ ...text, industries: d.value })} placeholder="Fintech, E-commerce, SaaS" />
        </Field>
        <Field label="Target companies" hint="Optional, up to 25. We check their career pages directly." validationMessage={errors.targetCompanies}>
          <Input value={text.targetCompanies} onChange={(_, d) => setText({ ...text, targetCompanies: d.value })} placeholder="Stripe, Groww, Zepto" />
        </Field>
        <Field label="Exclude roles mentioning" hint="Optional, comma separated" validationMessage={errors.excludeKeywords}>
          <Input value={text.excludeKeywords} onChange={(_, d) => setText({ ...text, excludeKeywords: d.value })} placeholder="Sales quota, Night shift" />
        </Field>
        <Switch
          checked={p.dailyAutoSearch !== false}
          onChange={(_, d) => setP({ ...p, dailyAutoSearch: d.checked })}
          label="Search for new jobs automatically every morning"
        />
        <div className={s.actions}>
          <Button type="submit" appearance="primary" icon={<SaveRegular />} disabled={busy}>{busy ? "Saving…" : "Save preferences"}</Button>
        </div>
      </form>
    </Card>
  );
}
