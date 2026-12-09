"use client";

import * as React from "react";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import { ThemeProvider } from "@mui/material/styles";
import CssBaseline from "@mui/material/CssBaseline";
import Snackbar from "@mui/material/Snackbar";
import Alert from "@mui/material/Alert";
import { makeTheme } from "./ui/theme";

const THEME_KEY = "jobpilot-theme";
type Mode = "light" | "dark";
type Intent = "success" | "error";

const ThemeContext = React.createContext<{ mode: Mode; toggle: () => void }>({ mode: "light", toggle: () => undefined });
export const useThemeMode = () => React.useContext(ThemeContext);
const NotifyContext = React.createContext<(message: string, intent?: Intent) => void>(() => undefined);
/** Shows a Material snackbar. */
export const useNotify = () => React.useContext(NotifyContext);

/** Material Design 3 theme (MUI + Emotion SSR for the App Router), remembered light/dark choice, and snackbars. */
export function Providers({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = React.useState<Mode>("light");
  const [toast, setToast] = React.useState<{ key: number; message: string; intent: Intent } | null>(null);

  React.useEffect(() => {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return setMode(saved);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setMode(mq.matches ? "dark" : "light");
    const on = (e: MediaQueryListEvent) => !window.localStorage.getItem(THEME_KEY) && setMode(e.matches ? "dark" : "light");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const theme = React.useMemo(() => makeTheme(mode), [mode]);
  const themeCtx = React.useMemo(
    () => ({
      mode,
      toggle: () =>
        setMode((m) => {
          const next = m === "dark" ? "light" : "dark";
          window.localStorage.setItem(THEME_KEY, next);
          return next;
        }),
    }),
    [mode],
  );
  const notify = React.useCallback((message: string, intent: Intent = "success") => setToast({ key: Date.now(), message, intent }), []);

  return (
    <AppRouterCacheProvider options={{ key: "mui" }}>
      <ThemeContext.Provider value={themeCtx}>
        <NotifyContext.Provider value={notify}>
          <ThemeProvider theme={theme}>
            <CssBaseline />
            {children}
            <Snackbar
              key={toast?.key}
              open={Boolean(toast)}
              autoHideDuration={toast?.intent === "error" ? 8000 : 4000}
              onClose={(_, reason) => reason !== "clickaway" && setToast(null)}
              anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
            >
              <Alert onClose={() => setToast(null)} severity={toast?.intent ?? "success"} variant="filled" sx={{ alignItems: "center" }}>
                {toast?.message}
              </Alert>
            </Snackbar>
          </ThemeProvider>
        </NotifyContext.Provider>
      </ThemeContext.Provider>
    </AppRouterCacheProvider>
  );
}
