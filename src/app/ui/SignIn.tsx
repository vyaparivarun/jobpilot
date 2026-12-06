"use client";

import * as React from "react";
import { Body1, Button, Caption1, Card, makeStyles, MessageBar, MessageBarBody, Spinner, Title2, tokens } from "@fluentui/react-components";
import { Shell } from "./Shell";
import { api } from "./api";
import { firebaseConfigured, googleIdToken } from "./firebaseClient";

const useStyles = makeStyles({
  wrap: { display: "flex", justifyContent: "center", paddingTop: tokens.spacingVerticalXXXL },
  card: { width: "100%", maxWidth: "420px", padding: tokens.spacingHorizontalXXL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL, alignItems: "stretch" },
  g: { width: "18px", height: "18px" },
});

function GoogleMark({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function SignIn() {
  const s = useStyles();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    try {
      const idToken = await googleIdToken();
      await api("/api/auth/google", { method: "POST", json: { idToken } });
      window.location.href = "/app";
    } catch (e) {
      const code = (e as { code?: string }).code ?? "";
      setError(code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request" ? "Sign-in was cancelled." : code === "auth/popup-blocked" ? "Your browser blocked the sign-in popup. Allow popups for this site and try again." : e instanceof Error ? e.message : "Sign-in failed");
      setBusy(false);
    }
  }

  return (
    <Shell>
      <div className={s.wrap}>
        <Card className={s.card}>
          <Title2 as="h1">Sign in to JobPilot</Title2>
          <Body1>Use your Google account. We only receive your name and verified email.</Body1>
          {error && <MessageBar intent="error"><MessageBarBody>{error}</MessageBarBody></MessageBar>}
          {!firebaseConfigured && <MessageBar intent="warning"><MessageBarBody>Sign-in is not configured yet.</MessageBarBody></MessageBar>}
          <Button size="large" appearance="secondary" icon={busy ? <Spinner size="tiny" /> : <GoogleMark className={s.g} />} disabled={busy || !firebaseConfigured} onClick={go}>
            {busy ? "Signing in…" : "Continue with Google"}
          </Button>
          <Caption1>By continuing you agree that we store your resume encrypted to find jobs for you. You can delete everything from Privacy &amp; account.</Caption1>
        </Card>
      </div>
    </Shell>
  );
}
