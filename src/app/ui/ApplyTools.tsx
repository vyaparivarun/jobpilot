"use client";

import * as React from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import DownloadOutlined from "@mui/icons-material/DownloadOutlined";
import KeyOutlined from "@mui/icons-material/KeyOutlined";
import ContentCopyOutlined from "@mui/icons-material/ContentCopyOutlined";
import { api } from "./api";
import type { Notify } from "./types";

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
    <Card>
      <CardContent sx={{ p: 3 }}>
        <Typography variant="h6">Application details</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Used by the extension to fill application forms. Stored encrypted.</Typography>
        <form onSubmit={save}>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
            {FIELDS.map((f) => (
              <TextField key={f.key} size="small" label={f.label} placeholder={f.placeholder} value={p[f.key]} error={Boolean(errors[f.key])} helperText={errors[f.key]} onChange={(e) => setP({ ...p, [f.key]: e.target.value })} />
            ))}
          </Box>
          <Button type="submit" variant="contained" disabled={busy} sx={{ mt: 2 }}>{busy ? "Saving…" : "Save details"}</Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function ExtensionCard({ notify }: { notify: Notify }) {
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
    <Card>
      <CardContent sx={{ p: 3 }}>
        <Typography variant="h6">Autofill extension for Chrome</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Fills Greenhouse, Lever and Ashby application forms. You check the form and press Submit yourself.</Typography>
        <Box component="ol" sx={{ m: 0, pl: 3, display: "grid", gap: 1 }}>
          <li><Typography variant="body2">Download and unzip the extension.</Typography></li>
          <li><Typography variant="body2">Open <code>chrome://extensions</code>, turn on Developer mode, click <strong>Load unpacked</strong> and pick the <code>jobpilot-extension</code> folder.</Typography></li>
          <li><Typography variant="body2">Create a token below and paste it into the extension&apos;s popup.</Typography></li>
          <li><Typography variant="body2">Approve jobs, open one from the extension, click <strong>Fill application</strong>, check it and submit.</Typography></li>
        </Box>
        <Stack direction="row" spacing={1} sx={{ mt: 2, flexWrap: "wrap", rowGap: 1 }}>
          <Button variant="outlined" href="/jobpilot-extension.zip" download startIcon={<DownloadOutlined />}>Download extension</Button>
          <Button variant="contained" startIcon={<KeyOutlined />} onClick={create}>{status?.connected ? "Create new token" : "Create token"}</Button>
          {status?.connected && <Button onClick={revoke}>Disconnect</Button>}
        </Stack>
        {token && (
          <Alert severity="warning" sx={{ mt: 2 }}>
            Copy this now; it won&apos;t be shown again. Anyone with it can read your approved jobs and application details.
            <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
              <TextField size="small" value={token} slotProps={{ input: { readOnly: true, sx: { fontFamily: "monospace" } } }} />
              <Button startIcon={<ContentCopyOutlined />} onClick={() => navigator.clipboard.writeText(token).then(() => notify("Token copied", "success"))}>Copy</Button>
            </Stack>
          </Alert>
        )}
        {status?.connected && !token && (
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 2 }}>
            Connected{status.lastUsedAt ? `, last used ${new Date(status.lastUsedAt).toLocaleString()}` : ", not used yet"}.
          </Typography>
        )}
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
          The extension only runs on Greenhouse, Lever and Ashby pages and never submits for you.{" "}
          <Link href="https://github.com/vyaparivarun/jobpilot/tree/main/extension" target="_blank" rel="noopener noreferrer">Source</Link>
        </Typography>
      </CardContent>
    </Card>
  );
}
