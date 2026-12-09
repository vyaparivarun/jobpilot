import type { Metadata } from "next";
import "@fontsource/roboto/400.css";
import "@fontsource/roboto/500.css";
import "@fontsource/roboto/700.css";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "JobPilot · Your AI job search copilot",
  description: "Upload your resume, tell us what you want, and get matched jobs with truthful, tailored resumes. You approve every application.",
  robots: { index: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
