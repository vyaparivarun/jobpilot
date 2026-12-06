"use client";

import { Button, Card, CardHeader, makeStyles, Text, Title1, Subtitle1, Body1, tokens, Caption1 } from "@fluentui/react-components";
import {
  DocumentArrowUpRegular,
  SearchSparkleRegular,
  CheckmarkCircleRegular,
  ShieldCheckmarkRegular,
  TextEditStyleRegular,
  PeopleTeamRegular,
} from "@fluentui/react-icons";
import { Shell } from "./Shell";

const useStyles = makeStyles({
  hero: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL, padding: `${tokens.spacingVerticalXXXL} 0`, maxWidth: "760px" },
  ctas: { display: "flex", gap: tokens.spacingHorizontalM, flexWrap: "wrap" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: tokens.spacingHorizontalL, marginTop: tokens.spacingVerticalXL },
  icon: { fontSize: "28px", color: tokens.colorBrandForeground1 },
  section: { marginTop: tokens.spacingVerticalXXXL },
  card: { padding: tokens.spacingHorizontalL },
});

const steps = [
  { icon: DocumentArrowUpRegular, title: "1. Upload your resume", body: "PDF only, encrypted at rest. Tell us the role, function, location, remote preference, and any industries or companies you want." },
  { icon: SearchSparkleRegular, title: "2. Agents find and rank jobs", body: "A multi-agent n8n workflow searches company career pages (Greenhouse, Lever, Ashby) and job APIs, then scores each role against your profile." },
  { icon: CheckmarkCircleRegular, title: "3. You approve, then apply", body: "Review each match with a tailored resume and a line-by-line diff. Approve a batch, then apply through each employer's own page." },
];

const promises = [
  { icon: TextEditStyleRegular, title: "No invented experience", body: "Tailoring only rephrases and reorders what's already in your resume. Every bullet cites its source line and is fact-checked twice." },
  { icon: PeopleTeamRegular, title: "You stay in control", body: "Nothing is submitted without your approval, and approvals are capped per day so applications stay high quality." },
  { icon: ShieldCheckmarkRegular, title: "Respectful sourcing", body: "We use official job APIs and public career feeds. For LinkedIn and Naukri we deep-link you to the listing instead of scraping." },
];

export function Landing() {
  const s = useStyles();
  return (
    <Shell actions={<Button as="a" href="/login" appearance="subtle">Sign in</Button>}>
      <section className={s.hero}>
        <Title1 as="h1">Find the right roles faster, with a resume tailored truthfully to each one.</Title1>
        <Subtitle1 as="p">
          JobPilot searches hundreds of company career pages and job boards, ranks openings against your experience, and prepares a tailored resume
          for each match. You review and approve every application.
        </Subtitle1>
        <div className={s.ctas}>
          <Button as="a" href="/signup" appearance="primary" size="large">Get started</Button>
          <Button as="a" href="/login" size="large">I have an account</Button>
        </div>
        <Caption1>JobPilot improves the quality and reach of your applications. It can't promise interviews; hiring decisions are always the employer's.</Caption1>
      </section>

      <section className={s.grid} aria-label="How it works">
        {steps.map(({ icon: Icon, title, body }) => (
          <Card key={title} className={s.card}>
            <CardHeader image={<Icon className={s.icon} />} header={<Text weight="semibold">{title}</Text>} />
            <Body1>{body}</Body1>
          </Card>
        ))}
      </section>

      <section className={`${s.grid} ${s.section}`} aria-label="Our principles">
        {promises.map(({ icon: Icon, title, body }) => (
          <Card key={title} appearance="subtle" className={s.card}>
            <CardHeader image={<Icon className={s.icon} />} header={<Text weight="semibold">{title}</Text>} />
            <Body1>{body}</Body1>
          </Card>
        ))}
      </section>
    </Shell>
  );
}
