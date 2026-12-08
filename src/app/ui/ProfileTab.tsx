"use client";

import * as React from "react";
import {
  Accordion, AccordionHeader, AccordionItem, AccordionPanel, Button, Caption1, Card, CardHeader,
  makeStyles, MessageBar, MessageBarBody, Spinner, Text, tokens, Body1,
} from "@fluentui/react-components";
import { DocumentPdfRegular, ArrowUploadRegular } from "@fluentui/react-icons";
import { api } from "./api";
import type { Me } from "./types";
import { ApplicantProfileCard, ExtensionCard } from "./ApplyTools";

const useStyles = makeStyles({
  grid: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.4fr)", gap: tokens.spacingHorizontalXL, "@media (max-width: 900px)": { gridTemplateColumns: "1fr" } },
  col: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXL },
  card: { padding: tokens.spacingHorizontalXL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM },
  lines: { maxHeight: "260px", overflowY: "auto", margin: 0, paddingLeft: tokens.spacingHorizontalXL, fontSize: tokens.fontSizeBase200 },
  actions: { display: "flex", gap: tokens.spacingHorizontalS, alignItems: "center", flexWrap: "wrap" },
});


export function ProfileTab({ me, reload, notify }: { me: Me; reload: () => Promise<void>; notify: (m: string, intent?: "success" | "error") => void }) {
  const s = useStyles();
  return (
    <div className={s.grid}>
      <div className={s.col}>
        <ResumeCard me={me} reload={reload} notify={notify} />
      </div>
      <div className={s.col}>
        <ApplicantProfileCard notify={notify} />
      </div>
    </div>
  );
}

export function ExtensionPage({ notify }: { notify: (m: string, intent?: "success" | "error") => void }) {
  return <div style={{ maxWidth: 720 }}><ExtensionCard notify={notify} /></div>;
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
