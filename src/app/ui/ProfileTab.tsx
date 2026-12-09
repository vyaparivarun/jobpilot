"use client";

import * as React from "react";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import CircularProgress from "@mui/material/CircularProgress";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import ExpandMoreOutlined from "@mui/icons-material/ExpandMoreOutlined";
import UploadFileOutlined from "@mui/icons-material/UploadFileOutlined";
import { api } from "./api";
import type { Me, Notify } from "./types";
import { ApplicantProfileCard, ExtensionCard } from "./ApplyTools";

export function ProfileTab({ me, reload, notify }: { me: Me; reload: () => Promise<void>; notify: Notify }) {
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0,1fr) minmax(0,1.3fr)" }, gap: 3, alignItems: "start" }}>
      <ResumeCard me={me} reload={reload} notify={notify} />
      <ApplicantProfileCard notify={notify} />
    </Box>
  );
}

export function ExtensionPage({ notify }: { notify: Notify }) {
  return <Box sx={{ maxWidth: 760 }}><ExtensionCard notify={notify} /></Box>;
}

function ResumeCard({ me, reload, notify }: { me: Me; reload: () => Promise<void>; notify: Notify }) {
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
      notify("Resume uploaded and read", "success");
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <Card>
      <CardContent sx={{ p: 3 }}>
        <Typography variant="h6">Resume</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>PDF, up to 5 MB. Stored encrypted.</Typography>
        {me.resume ? (
          <Typography variant="body2">
            <strong>{me.resume.fileName}</strong> · {me.resume.lineCount} lines read · uploaded {new Date(me.resume.uploadedAt).toLocaleDateString()}
          </Typography>
        ) : (
          <Typography variant="body2">No resume yet. Upload one to start.</Typography>
        )}
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
        <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} aria-label="Resume PDF" />
        <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
          <Button variant={me.resume ? "outlined" : "contained"} startIcon={busy ? <CircularProgress size={18} /> : <UploadFileOutlined />} disabled={busy} onClick={() => input.current?.click()}>
            {me.resume ? "Replace resume" : "Upload resume"}
          </Button>
          {me.resume && <Button href="/api/resume">Download</Button>}
        </Stack>
        {me.resume && (
          <Accordion sx={{ mt: 2 }}>
            <AccordionSummary expandIcon={<ExpandMoreOutlined />}><Typography variant="subtitle2">What we read from your resume</Typography></AccordionSummary>
            <AccordionDetails>
              <Typography variant="caption" color="text.secondary">Tailored resumes can only use these lines. If something is missing or wrong, fix your PDF and upload again.</Typography>
              <Box component="ol" start={0} sx={{ maxHeight: 280, overflowY: "auto", m: 0, mt: 1, pl: 3, fontSize: 13 }}>
                {me.resume.lines.map((l, i) => <li key={i}>{l}</li>)}
              </Box>
            </AccordionDetails>
          </Accordion>
        )}
      </CardContent>
    </Card>
  );
}
