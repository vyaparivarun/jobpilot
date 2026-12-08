"use client";

import * as React from "react";
import {
  Body1, Button, Caption1, Card, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, DialogTrigger,
  makeStyles, MessageBar, MessageBarBody, Spinner, Tab, TabList, Title2, Toast, ToastTitle, tokens, useToastController,
} from "@fluentui/react-components";
import {
  HomeRegular, BriefcaseRegular, FilterRegular, PersonRegular, PuzzlePieceRegular, ShieldLockRegular, ArrowSyncRegular,
} from "@fluentui/react-icons";
import { Header, UserMenu } from "./Shell";
import { ExtensionPage, ProfileTab } from "./ProfileTab";
import { JobsTab, type JobScope } from "./JobsTab";
import { Overview } from "./Overview";
import { FiltersPage, useFilterActions } from "./FiltersPage";
import { useSearchRunner } from "./common";
import { api } from "./api";
import { TOASTER_ID } from "../providers";
import type { Me } from "./types";

type Page = "overview" | "jobs" | "filters" | "profile" | "extension" | "settings";

const NAV: { value: Page; label: string; icon: React.ReactElement }[] = [
  { value: "overview", label: "Overview", icon: <HomeRegular /> },
  { value: "jobs", label: "Jobs", icon: <BriefcaseRegular /> },
  { value: "filters", label: "Search filters", icon: <FilterRegular /> },
  { value: "profile", label: "Resume & profile", icon: <PersonRegular /> },
  { value: "extension", label: "Autofill extension", icon: <PuzzlePieceRegular /> },
  { value: "settings", label: "Privacy & account", icon: <ShieldLockRegular /> },
];

const useStyles = makeStyles({
  page: { backgroundColor: tokens.colorNeutralBackground2, minHeight: "100vh" },
  layout: { display: "grid", gridTemplateColumns: "232px minmax(0, 1fr)", minHeight: "calc(100vh - 56px)", "@media (max-width: 900px)": { gridTemplateColumns: "1fr" } },
  side: {
    backgroundColor: tokens.colorNeutralBackground1,
    borderRight: `1px solid ${tokens.colorNeutralStroke2}`,
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalS}`,
    "@media (max-width: 900px)": { borderRight: "none", borderBottom: `1px solid ${tokens.colorNeutralStroke2}`, padding: tokens.spacingHorizontalS, overflowX: "auto" },
  },
  navWide: { "@media (max-width: 900px)": { display: "none" } },
  navNarrow: { display: "none", "@media (max-width: 900px)": { display: "flex" } },
  main: { padding: `${tokens.spacingVerticalXXL} ${tokens.spacingHorizontalXXL}`, maxWidth: "1280px", width: "100%", boxSizing: "border-box", "@media (max-width: 600px)": { padding: tokens.spacingHorizontalL } },
  head: { display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: tokens.spacingHorizontalM, marginBottom: tokens.spacingVerticalXL },
  card: { padding: tokens.spacingHorizontalXL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM, maxWidth: "640px" },
});

const SUBTITLE: Record<Page, string> = {
  overview: "Your filters, their latest runs and where every job stands.",
  jobs: "Review matches by filter and run, then approve the ones to apply to.",
  filters: "Each filter is a saved search with its own job list.",
  profile: "Your resume and the details the autofill extension uses.",
  extension: "Fill Greenhouse, Lever and Ashby application forms in one click.",
  settings: "How your data is protected, and how to delete it.",
};

export function Dashboard() {
  const s = useStyles();
  const [me, setMe] = React.useState<Me | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [page, setPage] = React.useState<Page>("overview");
  const [scope, setScope] = React.useState<JobScope>({ status: "new" });
  const { dispatchToast } = useToastController(TOASTER_ID);

  const notify = React.useCallback(
    (message: string, intent: "success" | "error" = "success") =>
      dispatchToast(<Toast><ToastTitle>{message}</ToastTitle></Toast>, { intent, timeout: intent === "error" ? 8000 : 4000 }),
    [dispatchToast],
  );

  const reload = React.useCallback(async () => {
    try {
      setMe(await api<Me>("/api/me"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your dashboard");
    }
  }, []);

  React.useEffect(() => void reload(), [reload]);

  const view = useSearchRunner(me?.searches ?? [], reload, notify);
  const emptyMe: Me = { profile: { name: "", email: "" }, resume: null, filters: [], searches: [], stats: {}, ai: true };
  const actions = useFilterActions(me ?? emptyMe, reload, notify);

  const goJobs = React.useCallback((o: { filterId?: string; searchId?: string; status?: string }) => {
    setScope({ filterId: o.filterId, searchId: o.searchId, status: o.status ?? "new" });
    setPage("jobs");
  }, []);

  const nav = (vertical: boolean) => (
    <TabList vertical={vertical} selectedValue={page} onTabSelect={(_, d) => setPage(d.value as Page)} size={vertical ? "large" : "medium"} aria-label="Sections">
      {NAV.map((n) => <Tab key={n.value} value={n.value} icon={n.icon}>{n.label}</Tab>)}
    </TabList>
  );

  const title = page === "overview" && me ? `Hi ${me.profile.name.split(" ")[0] || "there"}` : NAV.find((n) => n.value === page)!.label;

  return (
    <div className={s.page}>
      <Header actions={me && <UserMenu name={me.profile.name} email={me.profile.email} onSettings={() => setPage("settings")} />} />
      <div className={s.layout}>
        <aside className={s.side}>
          <div className={s.navWide}>{nav(true)}</div>
          <div className={s.navNarrow}>{nav(false)}</div>
        </aside>
        <main className={s.main}>
          {error && <MessageBar intent="error" style={{ marginBottom: 16 }}><MessageBarBody>{error}</MessageBarBody></MessageBar>}
          {!me ? <Spinner label="Loading…" /> : (
            <>
              <div className={s.head}>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <Title2 as="h1" style={{ margin: 0 }}>{title}</Title2>
                  <Body1 as="p" style={{ margin: 0 }}>{SUBTITLE[page]}</Body1>
                </div>
                {page === "jobs" && <Button appearance="subtle" icon={<ArrowSyncRegular />} onClick={() => reload()}>Refresh</Button>}
              </div>
              {page === "overview" && <Overview me={me} view={view} actions={actions} goJobs={goJobs} goPage={setPage} />}
              {page === "jobs" && <JobsTab me={me} scope={scope} setScope={setScope} notify={notify} onChanged={() => void reload()} />}
              {page === "filters" && <FiltersPage me={me} view={view} actions={actions} onViewJobs={(filterId) => goJobs({ filterId })} />}
              {page === "profile" && <ProfileTab me={me} reload={reload} notify={notify} />}
              {page === "extension" && <ExtensionPage notify={notify} />}
              {page === "settings" && <SettingsTab email={me.profile.email} notify={notify} />}
              {actions.dialogs}
            </>
          )}
        </main>
      </div>
    </div>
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
        filter settings and resume facts to the matching engine, never your email.
      </Body1>
      <Caption1>Deleting your account permanently removes your resume, filters, jobs, and activity history.</Caption1>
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
