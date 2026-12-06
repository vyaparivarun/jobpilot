"use client";

import * as React from "react";
import { Button, Card, Field, Input, Link, makeStyles, MessageBar, MessageBarBody, Text, Title2, tokens } from "@fluentui/react-components";
import { Shell } from "./Shell";
import { api, ApiError } from "./api";

const useStyles = makeStyles({
  wrap: { display: "flex", justifyContent: "center", paddingTop: tokens.spacingVerticalXXXL },
  card: { width: "100%", maxWidth: "420px", padding: tokens.spacingHorizontalXXL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL },
  form: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM },
});

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const s = useStyles();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    const fd = new FormData(e.currentTarget);
    try {
      await api(`/api/auth/${mode}`, { method: "POST", json: Object.fromEntries(fd) });
      window.location.href = "/app";
    } catch (err) {
      if (err instanceof ApiError && err.details) {
        setFieldErrors(Object.fromEntries(err.details.map((d) => [d.path, d.message])));
        setError("Please fix the highlighted fields.");
      } else setError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  }

  const isSignup = mode === "signup";
  return (
    <Shell>
      <div className={s.wrap}>
        <Card className={s.card}>
          <Title2 as="h1">{isSignup ? "Create your account" : "Welcome back"}</Title2>
          {error && (
            <MessageBar intent="error">
              <MessageBarBody>{error}</MessageBarBody>
            </MessageBar>
          )}
          <form className={s.form} onSubmit={onSubmit} noValidate>
            {isSignup && (
              <Field label="Full name" required validationMessage={fieldErrors.name}>
                <Input name="name" autoComplete="name" maxLength={80} />
              </Field>
            )}
            <Field label="Email" required validationMessage={fieldErrors.email}>
              <Input name="email" type="email" autoComplete="email" maxLength={254} />
            </Field>
            <Field
              label="Password"
              required
              validationMessage={fieldErrors.password}
              hint={isSignup ? "At least 12 characters with upper and lower case letters and a number." : undefined}
            >
              <Input name="password" type="password" autoComplete={isSignup ? "new-password" : "current-password"} maxLength={128} />
            </Field>
            <Button type="submit" appearance="primary" disabled={busy}>
              {busy ? "Please wait…" : isSignup ? "Create account" : "Sign in"}
            </Button>
          </form>
          <Text>
            {isSignup ? "Already have an account? " : "New to JobPilot? "}
            <Link href={isSignup ? "/login" : "/signup"}>{isSignup ? "Sign in" : "Create an account"}</Link>
          </Text>
        </Card>
      </div>
    </Shell>
  );
}
