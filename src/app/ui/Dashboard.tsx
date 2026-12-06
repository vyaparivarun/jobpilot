"use client";

import * as React from "react";
import {
  Body1, Button, Caption1, Card, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, DialogTrigger,
  makeStyles, MessageBar, MessageBarBody, Spinner, Tab, TabList, Title2, Toast, ToastTitle, tokens, useToastController,
} from "@fluentui/react-components";
import { PersonRegular, BriefcaseRegular, SettingsRegular } from "@fluentui/react-icons";
import { Shell, SignOutButton } from "./Shell";
import { ProfileTab } from "./ProfileTab";
import { JobsTab } from "./JobsTab";
import { api } from "./api";
import { TOASTER_ID } from "../providers";
import type { Me } from "./types";

const useStyles = makeStyles({
  head: { display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: tokens.spacingHorizontalM, marginBottom: tokens.spacingVerticalL },
  tabs: { marginBottom: tokens.spacingVerticalL },
  card: { padding: tokens.spacingHorizontalXL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM, maxWidth: "640px" },
});

export function Dashboard() {
  const s = useStyles();
  const [me, setMe] = React.useState<Me | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<"profile" | "jobs" | "settings">("profile");
  const { dispatchToast } = useToastController(TOASTER_ID);

  const notify = React.useCallback(
    (message: string, intent: "success" | "error" = "success") =>
      dispatchToast(<Toast><ToastTitle>{message}</ToastTitle></Toast>, { intent, timeout: intent === "error" ? 8000 : 4000 }),
    [dispatchToast],
  );

  const reload = React.useCallback(async () => {
    try {
      setMe(await api<Me>("/api/me"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your profile");
    }
  }, []);

  React.useEffect(() => void reload(), [reload]);

  return (
    <Shell actions={<SignOutButton />}>
      {error && <MessageBar intent="error"><MessageBarBody>{error}</MessageBarBody></MessageBar>}
      {!me ? <Spinner label="Loading…" /> : (
        <>
          <div className={s.head}>
            <div>
              <Title2 as="h1">Hi {me.profile.name.split(" ")[0]}</Title2>
              <Body1 as="p">Set up your profile, run a search, then review and approve the best matches.</Body1>
            </div>
          </div>
          <TabList className={s.tabs} selectedValue={tab} onTabSelect={(_, d) => setTab(d.value as typeof tab)} size="large">
            <Tab value="profile" icon={<PersonRegular />}>Profile & search</Tab>
            <Tab value="jobs" icon={<BriefcaseRegular />}>Jobs</Tab>
            <Tab value="settings" icon={<SettingsRegular />}>Privacy & account</Tab>
          </TabList>
          {tab === "profile" && <ProfileTab me={me} reload={reload} notify={notify} />}
          {tab === "jobs" && <JobsTab notify={notify} />}
          {tab === "settings" && <SettingsTab email={me.profile.email} notify={notify} />}
        </>
      )}
    </Shell>
  );
}

function SettingsTab({ email, notify }: { email: string; notify: (m: string, i?: "success" | "error") => void }) {
  const s = useStyles();
  const [busy, setBusy] = React.useState(false);
  return (
    <Card className={s.card}>
      <Body1>Signed in as <strong>{email}</strong>.</Body1>
      <Body1>
        Your resume, name, email and tailored resumes are encrypted with AES-256-GCM before they are stored. Job searches send only your
        preferences and resume facts to the matching engine, never your email.
      </Body1>
      <Caption1>Deleting your account permanently removes your resume, preferences, jobs, and activity history.</Caption1>
      <Dialog>
        <DialogTrigger disableButtonEnhancement>
          <Button appearance="primary" style={{ alignSelf: "flex-start", background: tokens.colorPaletteRedBackground3 }}>Delete my account and data</Button>
        </DialogTrigger>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Delete everything?</DialogTitle>
            <DialogContent>This can&apos;t be undone.</DialogContent>
            <DialogActions>
              <DialogTrigger disableButtonEnhancement><Button>Cancel</Button></DialogTrigger>
              <Button
                appearance="primary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await api("/api/me", { method: "DELETE" });
                    window.location.href = "/";
                  } catch (e) {
                    notify(e instanceof Error ? e.message : "Delete failed", "error");
                    setBusy(false);
                  }
                }}
              >
                Delete permanently
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </Card>
  );
}
