"use client";

import * as React from "react";
import { Body1, Button, Caption1, Card, CardHeader, Field, Input, Link, makeStyles, MessageBar, MessageBarBody, Text, tokens } from "@fluentui/react-components";
import { ArrowDownloadRegular, KeyRegular, PersonRegular, PuzzlePieceRegular, SaveRegular, CopyRegular } from "@fluentui/react-icons";
import { api } from "./api";

const useStyles = makeStyles({
  card: { padding: tokens.spacingHorizontalXL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM },
  row: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: tokens.spacingHorizontalM, "@media (max-width: 600px)": { gridTemplateColumns: "1fr" } },
  actions: { display: "flex", gap: tokens.spacingHorizontalS, alignItems: "center", flexWrap: "wrap" },
  steps: { margin: 0, paddingLeft: tokens.spacingHorizontalXL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXS },
  token: { fontFamily: tokens.fontFamilyMonospace },
});

type Notify = (m: string, i?: "success" | "error") => void;
interface Profile {
  phone: string; linkedin: string; github: string; portfolio: string; city: string; country: string; currentCompany: string;
  currentTitle: string; yearsExperience: string; noticePeriod: string; workAuthorization: string; expectedSalary: string;
}
const FIELDS: { key: keyof Profile; label: string; placeholder?: string }[] = [
  { key: "phone", label: "Phone", placeholder: "+91 98xxx xxxxx" },
  { key: "linkedin", label: "LinkedIn", placeholder: "https://www.linkedin.com/in/…" },
  { key: "city", label: "City", placeholder: "New Delhi" },
  { key: "country", label: "Country", placeholder: "India" },
  { key: "currentCompany", label: "Current company" },
  { key: "currentTitle", label: "Current title" },
  { key: "yearsExperience", label: "Years of experience", placeholder: "8" },
  { key: "noticePeriod", label: "Notice period", placeholder: "30 days" },
  { key: "expectedSalary", label: "Expected salary", placeholder: "Optional" },
  { key: "workAuthorization", label: "Work authorization", placeholder: "Indian citizen" },
  { key: "github", label: "GitHub", placeholder: "Optional" },
  { key: "portfolio", label: "Website / portfolio", placeholder: "Optional" },
];

export function ApplicantProfileCard({ notify }: { notify: Notify }) {
  const s = useStyles();
  const [p, setP] = React.useState<Profile | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    api<{ profile: Profile }>("/api/applicant-profile").then((r) => setP(r.profile)).catch(() => undefined);
  }, []);
  if (!p) return null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await api("/api/applicant-profile", { method: "PUT", json: p });
      notify("Application details saved", "success");
    } catch (err) {
      const d = (err as { details?: { path: string; message: string }[] }).details;
      if (d) setErrors(Object.fromEntries(d.map((x) => [x.path, x.message])));
      notify(err instanceof Error ? err.message : "Could not save", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className={s.card}>
      <CardHeader image={<PersonRegular fontSize={24} />} header={<Text weight="semibold">Application details</Text>} description={<Caption1>Used to fill application forms. Stored encrypted.</Caption1>} />
      <form onSubmit={save} className={s.card} style={{ padding: 0 }}>
        <div className={s.row}>
          {FIELDS.map((f) => (
            <Field key={f.key} label={f.label} validationMessage={errors[f.key]}>
              <Input value={p[f.key]} placeholder={f.placeholder} onChange={(_, d) => setP({ ...p, [f.key]: d.value })} />
            </Field>
          ))}
        </div>
        <div className={s.actions}>
          <Button type="submit" appearance="primary" icon={<SaveRegular />} disabled={busy}>{busy ? "Saving…" : "Save details"}</Button>
        </div>
      </form>
    </Card>
  );
}

export function ExtensionCard({ notify }: { notify: Notify }) {
  const s = useStyles();
  const [status, setStatus] = React.useState<{ connected: boolean; lastUsedAt?: string | null } | null>(null);
  const [token, setToken] = React.useState<string | null>(null);
  const load = React.useCallback(() => api<{ connected: boolean; lastUsedAt?: string | null }>("/api/extension/token").then(setStatus).catch(() => undefined), []);
  React.useEffect(() => void load(), [load]);

  async function create() {
    try {
      const r = await api<{ token: string }>("/api/extension/token", { method: "POST" });
      setToken(r.token);
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not create a token", "error");
    }
  }
  async function revoke() {
    await api("/api/extension/token", { method: "DELETE" });
    setToken(null);
    await load();
    notify("Extension disconnected", "success");
  }

  return (
    <Card className={s.card}>
      <CardHeader image={<PuzzlePieceRegular fontSize={24} />} header={<Text weight="semibold">Autofill extension (Chrome)</Text>} description={<Caption1>Fills Greenhouse, Lever and Ashby applications. You review and click Submit.</Caption1>} />
      <ol className={s.steps}>
        <li><Body1>Download and unzip the extension.</Body1></li>
        <li><Body1>Open <code>chrome://extensions</code>, turn on Developer mode, click <strong>Load unpacked</strong> and pick the <code>jobpilot-extension</code> folder.</Body1></li>
        <li><Body1>Create a token below and paste it into the extension&apos;s popup.</Body1></li>
        <li><Body1>Approve jobs, open one from the extension, click <strong>Fill application</strong>, check it and submit.</Body1></li>
      </ol>
      <div className={s.actions}>
        <Button as="a" href="/jobpilot-extension.zip" download icon={<ArrowDownloadRegular />}>Download extension</Button>
        <Button appearance="primary" icon={<KeyRegular />} onClick={create}>{status?.connected ? "Create new token" : "Create token"}</Button>
        {status?.connected && <Button appearance="subtle" onClick={revoke}>Disconnect</Button>}
      </div>
      {token && (
        <MessageBar intent="warning">
          <MessageBarBody>
            Copy this now; it won&apos;t be shown again. Anyone with it can read your approved jobs and application details.
            <div className={s.actions}>
              <Input readOnly value={token} className={s.token} style={{ flex: 1, minWidth: 0 }} />
              <Button icon={<CopyRegular />} onClick={() => navigator.clipboard.writeText(token).then(() => notify("Token copied", "success"))}>Copy</Button>
            </div>
          </MessageBarBody>
        </MessageBar>
      )}
      {status?.connected && !token && <Caption1>Connected{status.lastUsedAt ? `, last used ${new Date(status.lastUsedAt).toLocaleString()}` : ", not used yet"}.</Caption1>}
      <Caption1>Free and open: the extension only runs on Greenhouse, Lever and Ashby pages and never submits for you. <Link href="https://github.com/vyaparivarun/jobpilot/tree/main/extension" target="_blank">Source</Link></Caption1>
    </Card>
  );
}
