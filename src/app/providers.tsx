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

/** Fluent 2 (React v9) + Griffel SSR wiring for the Next.js App Router. */
export function Providers({ children }: { children: React.ReactNode }) {
  const [renderer] = React.useState(() => createDOMRenderer());
  const didInsert = React.useRef(false);
  const [dark, setDark] = React.useState(false);

  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setDark(mq.matches);
    const on = (e: MediaQueryListEvent) => setDark(e.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  useServerInsertedHTML(() => {
    if (didInsert.current) return null;
    didInsert.current = true;
    return <>{renderToStyleElements(renderer)}</>;
  });

  return (
    <RendererProvider renderer={renderer}>
      <SSRProvider>
        <FluentProvider theme={dark ? webDarkTheme : webLightTheme} style={{ minHeight: "100vh" }}>
          {children}
          <Toaster toasterId={TOASTER_ID} position="bottom-end" />
        </FluentProvider>
      </SSRProvider>
    </RendererProvider>
  );
}
