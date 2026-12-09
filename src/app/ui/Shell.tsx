"use client";

import * as React from "react";
import AppBar from "@mui/material/AppBar";
import Toolbar from "@mui/material/Toolbar";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Avatar from "@mui/material/Avatar";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import ListItemIcon from "@mui/material/ListItemIcon";
import Divider from "@mui/material/Divider";
import Button from "@mui/material/Button";
import RocketLaunchOutlined from "@mui/icons-material/RocketLaunchOutlined";
import DarkModeOutlined from "@mui/icons-material/DarkModeOutlined";
import LightModeOutlined from "@mui/icons-material/LightModeOutlined";
import LogoutOutlined from "@mui/icons-material/LogoutOutlined";
import ShieldOutlined from "@mui/icons-material/ShieldOutlined";
import { useTheme } from "@mui/material/styles";
import { useThemeMode } from "../providers";

export function ThemeToggle() {
  const { mode, toggle } = useThemeMode();
  const label = mode === "dark" ? "Switch to light theme" : "Switch to dark theme";
  return (
    <Tooltip title={label}>
      <IconButton onClick={toggle} aria-label={label}>{mode === "dark" ? <LightModeOutlined /> : <DarkModeOutlined />}</IconButton>
    </Tooltip>
  );
}

/** M3 small top app bar. */
export function Header({ actions, leading }: { actions?: React.ReactNode; leading?: React.ReactNode }) {
  const t = useTheme();
  return (
    <AppBar position="sticky" elevation={0} sx={{ bgcolor: t.m3.surface, color: t.m3.onSurface, borderBottom: `1px solid ${t.m3.outlineVariant}` }}>
      <Toolbar sx={{ gap: 1, minHeight: 64 }}>
        {leading}
        <Box component="a" href="/" aria-label="JobPilot home" sx={{ display: "flex", alignItems: "center", gap: 1, color: "inherit", textDecoration: "none" }}>
          <RocketLaunchOutlined sx={{ color: t.m3.primary }} />
          <Typography variant="h5" component="span" sx={{ fontWeight: 500 }}>JobPilot</Typography>
        </Box>
        <Box sx={{ flex: 1 }} />
        <ThemeToggle />
        {actions}
      </Toolbar>
    </AppBar>
  );
}

/** Page frame for the landing and sign-in pages. */
export function Shell({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <Header actions={actions} />
      <Box component="main" sx={{ maxWidth: 1120, mx: "auto", px: { xs: 2, md: 4 }, py: { xs: 3, md: 6 } }}>{children}</Box>
    </Box>
  );
}

export async function signOut() {
  await fetch("/api/auth/logout", { method: "POST" });
  window.location.href = "/";
}

export function SignInButton() {
  return <Button href="/login" variant="text">Sign in</Button>;
}

export function UserMenu({ name, email, onSettings }: { name: string; email: string; onSettings: () => void }) {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const t = useTheme();
  return (
    <>
      <IconButton aria-label="Account menu" onClick={(e) => setAnchor(e.currentTarget)} sx={{ p: 0.5 }}>
        <Avatar sx={{ width: 32, height: 32, bgcolor: t.m3.primaryContainer, color: t.m3.onPrimaryContainer, fontSize: 14 }}>
          {name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "?"}
        </Avatar>
      </IconButton>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }}>
        <Box sx={{ px: 2, py: 1 }}>
          <Typography variant="subtitle2">{name}</Typography>
          <Typography variant="caption" color="text.secondary">{email}</Typography>
        </Box>
        <Divider />
        <MenuItem onClick={() => { setAnchor(null); onSettings(); }}><ListItemIcon><ShieldOutlined fontSize="small" /></ListItemIcon>Privacy & account</MenuItem>
        <MenuItem onClick={signOut}><ListItemIcon><LogoutOutlined fontSize="small" /></ListItemIcon>Sign out</MenuItem>
      </Menu>
    </>
  );
}
