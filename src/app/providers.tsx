"use client";

import * as React from "react";
import { useServerInsertedHTML } from "next/navigation";
import {
  createDOMRenderer,
  renderToStyleElements,
  RendererProvider,
  SSRProvider,
  FluentProvider,
  webLightTheme,
  webDarkTheme,
  Toaster,
} from "@fluentui/react-components";

export const TOASTER_ID = "jobpilot-toaster";
const THEME_KEY = "jobpilot-theme";

type Mode = "light" | "dark";
const ThemeContext = React.createContext<{ mode: Mode; toggle: () => void }>({ mode: "light", toggle: () => undefined });
export const useThemeMode = () => React.useContext(ThemeContext);

/** Fluent 2 (React v9) + Griffel SSR wiring for the Next.js App Router, with a remembered light/dark choice. */
export function Providers({ children }: { children: React.ReactNode }) {
  const [renderer] = React.useState(() => createDOMRenderer());
  const didInsert = React.useRef(false);
  const [mode, setMode] = React.useState<Mode>("light");

  React.useEffect(() => {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") {
      setMode(saved);
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setMode(mq.matches ? "dark" : "light");
    const on = (e: MediaQueryListEvent) => !window.localStorage.getItem(THEME_KEY) && setMode(e.matches ? "dark" : "light");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  React.useEffect(() => {
    document.documentElement.style.colorScheme = mode;
  }, [mode]);

  const value = React.useMemo(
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

  useServerInsertedHTML(() => {
    if (didInsert.current) return null;
    didInsert.current = true;
    return <>{renderToStyleElements(renderer)}</>;
  });

  return (
    <RendererProvider renderer={renderer}>
      <SSRProvider>
        <ThemeContext.Provider value={value}>
          <FluentProvider theme={mode === "dark" ? webDarkTheme : webLightTheme} style={{ minHeight: "100vh" }}>
            {children}
            <Toaster toasterId={TOASTER_ID} position="bottom-end" />
          </FluentProvider>
        </ThemeContext.Provider>
      </SSRProvider>
    </RendererProvider>
  );
}
