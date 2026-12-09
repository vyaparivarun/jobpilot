"use client";

import * as React from "react";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import Chip from "@mui/material/Chip";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemText from "@mui/material/ListItemText";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useTheme } from "@mui/material/styles";
import AddOutlined from "@mui/icons-material/AddOutlined";
import PlayArrowOutlined from "@mui/icons-material/PlayArrowOutlined";
import CheckCircleOutlined from "@mui/icons-material/CheckCircleOutlined";
import RadioButtonUncheckedOutlined from "@mui/icons-material/RadioButtonUncheckedOutlined";
import { FilterGrid, type useFilterActions } from "./FiltersPage";
import { runLabel, STAGE_LABEL } from "./common";
import type { Me, Search } from "./types";

export function Overview({ me, view, actions, goJobs, goPage }: {
  me: Me; view: (x: Search) => Search; actions: ReturnType<typeof useFilterActions>;
  goJobs: (opts: { filterId?: string; status?: string }) => void; goPage: (p: "profile" | "filters" | "extension") => void;
}) {
  const t = useTheme();
  const totals = Object.values(me.stats).reduce<Record<string, number>>((acc, st) => {
    for (const [k, v] of Object.entries(st)) acc[k] = (acc[k] ?? 0) + v;
    return acc;
  }, {});
  const setupDone = Boolean(me.resume) && me.filters.length > 0;
  const firstFilter = me.filters[0]?.id;

  return (
    <Stack spacing={4}>
      {!me.ai && (
        <Alert severity="info" variant="outlined">
          <AlertTitle>AI is off, so matching uses rules only</AlertTitle>
          Jobs are matched on title, seniority and location, and tailored resumes are not written. To turn AI on, add a free Gemini key as GEMINI_API_KEY in Vercel and redeploy.
        </Alert>
      )}

      {!setupDone && (
        <Card sx={{ p: 3 }}>
          <Typography variant="h6" gutterBottom>Get set up</Typography>
          {[
            { done: Boolean(me.resume), label: "Upload your resume", action: () => goPage("profile"), cta: "Upload" },
            { done: me.filters.length > 0, label: "Create a search filter: role, seniority, locations", action: actions.create, cta: "Create" },
          ].map((x) => (
            <Stack key={x.label} direction="row" spacing={1.5} sx={{ alignItems: "center", py: 1 }}>
              {x.done ? <CheckCircleOutlined sx={{ color: t.m3.tertiary }} /> : <RadioButtonUncheckedOutlined color="disabled" />}
              <Typography variant="body1" sx={{ flex: 1 }}>{x.label}</Typography>
              {!x.done && <Button variant="tonal" size="small" onClick={x.action}>{x.cta}</Button>}
            </Stack>
          ))}
        </Card>
      )}

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, 1fr)", md: "repeat(4, 1fr)" }, gap: 2 }}>
        {[
          { k: "new", label: "To review" },
          { k: "shortlisted", label: "Shortlisted" },
          { k: "approved", label: "Ready to apply" },
          { k: "applied", label: "Applied" },
        ].map((x) => (
          <Card key={x.k} sx={{ bgcolor: x.k === "new" ? t.m3.primaryContainer : undefined, color: x.k === "new" ? t.m3.onPrimaryContainer : undefined, border: x.k === "new" ? "none" : undefined }}>
            <CardActionArea onClick={() => goJobs({ filterId: firstFilter, status: x.k })} sx={{ p: 2.5 }} disabled={!firstFilter}>
              <Typography variant="h3" component="div">{totals[x.k] ?? 0}</Typography>
              <Typography variant="body2">{x.label}</Typography>
            </CardActionArea>
          </Card>
        ))}
      </Box>

      <Box>
        <Stack direction="row" sx={{ alignItems: "center", mb: 2, gap: 1, flexWrap: "wrap" }}>
          <Typography variant="h5" component="h2" sx={{ flex: 1 }}>Your filters</Typography>
          {me.filters.length > 1 && <Button variant="outlined" startIcon={<PlayArrowOutlined />} disabled={actions.busyId === "all"} onClick={() => actions.run("all")}>Run all</Button>}
          <Button variant="contained" startIcon={<AddOutlined />} onClick={actions.create}>New filter</Button>
        </Stack>
        {me.filters.length ? <FilterGrid me={me} view={view} actions={actions} onView={(filterId) => goJobs({ filterId })} /> : <Typography color="text.secondary">No filters yet.</Typography>}
      </Box>

      {me.searches.length > 0 && (
        <Box>
          <Typography variant="h5" component="h2" sx={{ mb: 1 }}>Recent runs</Typography>
          <Card>
            <List disablePadding>
              {me.searches.slice(0, 6).map((raw, i) => {
                const x = view(raw);
                const running = x.status === "running";
                return (
                  <ListItem
                    key={x.id}
                    divider={i < Math.min(me.searches.length, 6) - 1}
                    secondaryAction={x.status === "completed" && (x.stats.stored ?? 0) > 0 && x.filterId ? <Button size="small" onClick={() => goJobs({ filterId: x.filterId })}>Open</Button> : undefined}
                  >
                    <ListItemText
                      primary={`${x.filterName ?? "Search"} · ${runLabel(x)}`}
                      secondary={running ? STAGE_LABEL[x.stage ?? "profile"] : x.status === "failed" ? `Failed: ${x.error ?? ""}` : `${x.stats.stored ?? 0} matching jobs, ${x.stats.newJobs ?? 0} new · ${x.stats.fetched ?? 0} scanned`}
                    />
                    {running && <Chip size="small" label="Searching" color="primary" sx={{ mr: 8 }} />}
                  </ListItem>
                );
              })}
            </List>
          </Card>
        </Box>
      )}
    </Stack>
  );
}
