"use client";

import * as React from "react";
import { Button, makeStyles, Text, tokens } from "@fluentui/react-components";
import { RocketRegular } from "@fluentui/react-icons";

const useStyles = makeStyles({
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalXXL}`,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
    position: "sticky",
    top: 0,
    zIndex: 10,
  },
  brand: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, textDecoration: "none", color: tokens.colorNeutralForeground1 },
  logo: { color: tokens.colorBrandForeground1, fontSize: "24px" },
  main: { maxWidth: "1200px", margin: "0 auto", padding: `${tokens.spacingVerticalXXL} ${tokens.spacingHorizontalXL}` },
  page: { backgroundColor: tokens.colorNeutralBackground2, minHeight: "100vh" },
});

export function Shell({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  const s = useStyles();
  return (
    <div className={s.page}>
      <header className={s.header}>
        <a href="/" className={s.brand} aria-label="JobPilot home">
          <RocketRegular className={s.logo} />
          <Text weight="semibold" size={500}>JobPilot</Text>
        </a>
        <nav>{actions}</nav>
      </header>
      <main className={s.main}>{children}</main>
    </div>
  );
}

export function SignOutButton() {
  const [busy, setBusy] = React.useState(false);
  return (
    <Button
      appearance="subtle"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch("/api/auth/logout", { method: "POST" });
        window.location.href = "/";
      }}
    >
      Sign out
    </Button>
  );
}
