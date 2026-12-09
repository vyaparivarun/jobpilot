"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Typography from "@mui/material/Typography";
import Stack from "@mui/material/Stack";
import UploadFileOutlined from "@mui/icons-material/UploadFileOutlined";
import TravelExploreOutlined from "@mui/icons-material/TravelExploreOutlined";
import TaskAltOutlined from "@mui/icons-material/TaskAltOutlined";
import VerifiedUserOutlined from "@mui/icons-material/VerifiedUserOutlined";
import EditNoteOutlined from "@mui/icons-material/EditNoteOutlined";
import FrontHandOutlined from "@mui/icons-material/FrontHandOutlined";
import { useTheme } from "@mui/material/styles";
import { Shell, SignInButton } from "./Shell";

const steps = [
  { Icon: UploadFileOutlined, title: "1. Upload your resume", body: "PDF, encrypted at rest. Then save a filter for each kind of job: role, seniority, locations, work mode and target companies." },
  { Icon: TravelExploreOutlined, title: "2. JobPilot finds matching jobs", body: "It searches company career pages and public job boards, and keeps only jobs that fit your filter, grouped by run." },
  { Icon: TaskAltOutlined, title: "3. You approve, then apply", body: "Review each match, approve the ones you want, and apply on the employer's own page. The extension can fill the forms." },
];
const promises = [
  { Icon: EditNoteOutlined, title: "No invented experience", body: "Tailoring only rephrases what's already in your resume, and every bullet cites its source line." },
  { Icon: FrontHandOutlined, title: "You stay in control", body: "Nothing is submitted without you." },
  { Icon: VerifiedUserOutlined, title: "Respectful sourcing", body: "Official job APIs and public career pages only. No LinkedIn or Naukri scraping." },
];

export function Landing() {
  const t = useTheme();
  return (
    <Shell actions={<SignInButton />}>
      <Stack spacing={3} sx={{ maxWidth: 760, py: { xs: 2, md: 6 } }}>
        <Typography variant="h1" component="h1" sx={{ fontSize: { xs: 34, md: 45 }, lineHeight: { xs: "42px", md: "52px" } }}>
          Find the right roles faster, with a resume tailored truthfully to each one.
        </Typography>
        <Typography variant="body1" color="text.secondary">
          JobPilot searches company career pages and job boards for the jobs you describe, keeps them organised by search, and prepares your
          application. You review and approve every one.
        </Typography>
        <Box><Button href="/login" variant="contained" size="large">Continue with Google</Button></Box>
        <Typography variant="caption" color="text.secondary">JobPilot can&apos;t promise interviews; hiring decisions are always the employer&apos;s.</Typography>
      </Stack>
      {[steps, promises].map((group, gi) => (
        <Box key={gi} sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" }, gap: 2, mt: gi ? 2 : 4 }}>
          {group.map(({ Icon, title, body }) => (
            <Card key={title} sx={gi ? { bgcolor: "transparent" } : undefined}>
              <CardContent>
                <Icon sx={{ color: t.m3.primary, mb: 1 }} />
                <Typography variant="h6" gutterBottom>{title}</Typography>
                <Typography variant="body2" color="text.secondary">{body}</Typography>
              </CardContent>
            </Card>
          ))}
        </Box>
      ))}
    </Shell>
  );
}
