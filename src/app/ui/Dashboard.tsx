"use client";

import * as React from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import { useTheme } from "@mui/material/styles";
import MenuOutlined from "@mui/icons-material/MenuOutlined";
import HomeOutlined from "@mui/icons-material/HomeOutlined";
import WorkOutlineOutlined from "@mui/icons-material/WorkOutlineOutlined";
import FilterAltOutlined from "@mui/icons-material/FilterAltOutlined";
import PersonOutlineOutlined from "@mui/icons-material/PersonOutlineOutlined";
import ExtensionOutlined from "@mui/icons-material/ExtensionOutlined";
import ShieldOutlined from "@mui/icons-material/ShieldOutlined";
import { Header, UserMenu } from "./Shell";
import { ExtensionPage, ProfileTab } from "./ProfileTab";
import { JobsTab, type JobScope } from "./JobsTab";
import { Overview } from "./Overview";
import { FiltersPage, useFilterActions } from "./FiltersPage";
import { useSearchRunner } from "./common";
import { api } from "./api";
import { useNotify } from "../providers";
import type { Me } from "./types";

type Page = "overview" | "jobs" | "filters" | "profile" | "extension" | "settings";

const NAV: { value: Page; label: string; Icon: typeof HomeOutlined }[] = [
  { value: "overview", label: "Home", Icon: HomeOutlined },
  { value: "jobs", label: "Jobs", Icon: WorkOutlineOutlined },
  { value: "filters", label: "Search filters", Icon: FilterAltOutlined },
  { value: "profile", label: "Resume & profile", Icon: PersonOutlineOutlined },
  { value: "extension", label: "Autofill extension", Icon: ExtensionOutlined },
  { value: "settings", label: "Privacy & account", Icon: ShieldOutlined },
];

const SUBTITLE: Record<Page, string> = {
  overview: "Your filters and how their latest runs went.",
  jobs: "Pick a filter, then review its jobs run by run.",
  filters: "Each filter is one kind of job you want. Only jobs that fit it are kept.",
  profile: "Your resume and the details the extension fills in.",
  extension: "Fill Greenhouse, Lever and Ashby forms in one click.",
  settings: "How your data is protected, and how to delete it.",
};

const DRAWER = 280;

export function Dashboard() {
  const t = useTheme();
  const wide = useMediaQuery(t.breakpoints.up("md"));
  const notify = useNotify();
  const [me, setMe] = React.useState<Me | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [page, setPage] = React.useState<Page>("overview");
  const [mobileNav, setMobileNav] = React.useState(false);
  const [scope, setScope] = React.useState<JobScope>({ status: "new" });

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

  const go = (p: Page) => {
    setPage(p);
    setMobileNav(false);
    window.scrollTo({ top: 0 });
  };
  const goJobs = React.useCallback((o: { filterId?: string; status?: string }) => {
    setScope({ filterId: o.filterId, status: o.status ?? "new" });
    setPage("jobs");
    window.scrollTo({ top: 0 });
  }, []);

  const nav = (
    <Box sx={{ p: 1.5 }}>
      <List disablePadding sx={{ display: "grid", gap: 0.5 }}>
        {NAV.map(({ value, label, Icon }) => (
          <ListItemButton key={value} selected={page === value} onClick={() => go(value)} aria-current={page === value ? "page" : undefined}>
            <ListItemIcon sx={{ minWidth: 40, color: "inherit" }}><Icon /></ListItemIcon>
            <ListItemText primary={label} slotProps={{ primary: { variant: "subtitle2" } }} />
            {value === "jobs" && me && Object.values(me.stats).reduce((a, s) => a + (s.new ?? 0), 0) > 0 && (
              <Typography variant="caption" sx={{ fontWeight: 500 }}>{Object.values(me.stats).reduce((a, s) => a + (s.new ?? 0), 0)}</Typography>
            )}
          </ListItemButton>
        ))}
      </List>
    </Box>
  );

  const title = page === "overview" && me ? `Hi ${me.profile.name.split(" ")[0] || "there"}` : NAV.find((n) => n.value === page)!.label;

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <Header
        leading={!wide && <IconButton aria-label="Open navigation" onClick={() => setMobileNav(true)} edge="start"><MenuOutlined /></IconButton>}
        actions={me && <UserMenu name={me.profile.name} email={me.profile.email} onSettings={() => go("settings")} />}
      />
      <Box sx={{ display: "flex" }}>
        {wide ? (
          <Box component="nav" sx={{ width: DRAWER, flexShrink: 0, position: "sticky", top: 64, alignSelf: "flex-start", height: "calc(100vh - 64px)", overflowY: "auto" }}>{nav}</Box>
        ) : (
          <Drawer open={mobileNav} onClose={() => setMobileNav(false)} slotProps={{ paper: { sx: { width: DRAWER, borderRadius: "0 16px 16px 0" } } }}>{nav}</Drawer>
        )}
        <Box component="main" sx={{ flex: 1, minWidth: 0, px: { xs: 2, md: 4 }, py: { xs: 3, md: 4 }, maxWidth: 1240 }}>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          {!me ? <Box sx={{ py: 8, textAlign: "center" }}><CircularProgress /></Box> : (
            <>
              <Box sx={{ mb: 3 }}>
                <Typography variant="h3" component="h1">{title}</Typography>
                <Typography variant="body1" color="text.secondary">{SUBTITLE[page]}</Typography>
              </Box>
              {page === "overview" && <Overview me={me} view={view} actions={actions} goJobs={goJobs} goPage={go} />}
              {page === "jobs" && <JobsTab me={me} scope={scope} setScope={setScope} notify={notify} onChanged={() => void reload()} />}
              {page === "filters" && <FiltersPage me={me} view={view} actions={actions} onViewJobs={(filterId) => goJobs({ filterId })} />}
              {page === "profile" && <ProfileTab me={me} reload={reload} notify={notify} />}
              {page === "extension" && <ExtensionPage notify={notify} />}
              {page === "settings" && <SettingsTab email={me.profile.email} notify={notify} />}
              {actions.dialogs}
            </>
          )}
        </Box>
      </Box>
    </Box>
  );
}

function SettingsTab({ email, notify }: { email: string; notify: (m: string, i?: "success" | "error") => void }) {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  return (
    <Card sx={{ maxWidth: 680 }}>
      <CardContent sx={{ p: 3, display: "grid", gap: 2 }}>
        <Typography variant="body1">Signed in as <strong>{email}</strong>.</Typography>
        <Typography variant="body2" color="text.secondary">
          Your resume, name, email and tailored resumes are encrypted with AES-256-GCM before they are stored. Job searches use only your filter settings
          and resume lines, never your email.
        </Typography>
        <Typography variant="body2" color="text.secondary">Deleting your account permanently removes your resume, filters, jobs and activity history.</Typography>
        <Box><Button variant="outlined" color="error" onClick={() => setOpen(true)}>Delete my account and data</Button></Box>
      </CardContent>
      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="xs">
        <DialogTitle>Delete everything?</DialogTitle>
        <DialogContent><DialogContentText>This can&apos;t be undone.</DialogContentText></DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            color="error"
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
      </Dialog>
    </Card>
  );
}
