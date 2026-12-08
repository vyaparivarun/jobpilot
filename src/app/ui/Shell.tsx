"use client";

import * as React from "react";
import { Avatar, Button, makeStyles, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Text, tokens, Tooltip } from "@fluentui/react-components";
import { RocketRegular, WeatherMoonRegular, WeatherSunnyRegular, SignOutRegular, ShieldLockRegular } from "@fluentui/react-icons";
import { useThemeMode } from "../providers";

const useStyles = makeStyles({
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: tokens.spacingHorizontalM,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalXL}`,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
    position: "sticky",
    top: 0,
    zIndex: 10,
    height: "56px",
    boxSizing: "border-box",
  },
  brand: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, textDecoration: "none", color: tokens.colorNeutralForeground1 },
  logo: { color: tokens.colorBrandForeground1, fontSize: "24px" },
  right: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS },
  main: { maxWidth: "1200px", margin: "0 auto", padding: `${tokens.spacingVerticalXXL} ${tokens.spacingHorizontalXL}` },
  page: { backgroundColor: tokens.colorNeutralBackground2, minHeight: "100vh" },
});

export function ThemeToggle() {
  const { mode, toggle } = useThemeMode();
  const label = mode === "dark" ? "Switch to light theme" : "Switch to dark theme";
  return (
    <Tooltip content={label} relationship="label">
      <Button appearance="subtle" icon={mode === "dark" ? <WeatherSunnyRegular /> : <WeatherMoonRegular />} onClick={toggle} aria-label={label} />
    </Tooltip>
  );
}

export function Header({ actions }: { actions?: React.ReactNode }) {
  const s = useStyles();
  return (
    <header className={s.header}>
      <a href="/" className={s.brand} aria-label="JobPilot home">
        <RocketRegular className={s.logo} />
        <Text weight="semibold" size={500}>JobPilot</Text>
      </a>
      <nav className={s.right}>
        <ThemeToggle />
        {actions}
      </nav>
    </header>
  );
}

/** Simple page frame used by the landing and sign-in pages. The dashboard has its own layout. */
export function Shell({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  const s = useStyles();
  return (
    <div className={s.page}>
      <Header actions={actions} />
      <main className={s.main}>{children}</main>
    </div>
  );
}

async function signOut() {
  await fetch("/api/auth/logout", { method: "POST" });
  window.location.href = "/";
}

export function SignOutButton() {
  return <Button appearance="subtle" onClick={signOut}>Sign out</Button>;
}

export function UserMenu({ name, email, onSettings }: { name: string; email: string; onSettings: () => void }) {
  return (
    <Menu positioning="below-end">
      <MenuTrigger disableButtonEnhancement>
        <Button appearance="subtle" aria-label="Account menu" icon={<Avatar name={name} size={28} color="colorful" />} />
      </MenuTrigger>
      <MenuPopover>
        <div style={{ padding: "8px 12px", display: "flex", flexDirection: "column" }}>
          <Text weight="semibold">{name}</Text>
          <Text size={200}>{email}</Text>
        </div>
        <MenuList>
          <MenuItem icon={<ShieldLockRegular />} onClick={onSettings}>Privacy & account</MenuItem>
          <MenuItem icon={<SignOutRegular />} onClick={signOut}>Sign out</MenuItem>
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}
