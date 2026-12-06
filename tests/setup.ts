import { randomBytes } from "node:crypto";
import { vi } from "vitest";

process.env.SESSION_SECRET ??= randomBytes(32).toString("base64");
process.env.ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.N8N_CALLBACK_SECRET ??= "test-callback-secret-0123456789abcdef";
process.env.N8N_WEBHOOK_URL ??= "https://n8n.test/webhook/jobpilot-search";
process.env.N8N_WEBHOOK_TOKEN ??= "test-webhook-token-0123456789abcdef";
process.env.APP_URL ??= "https://jobpilot.test";
process.env.MONGODB_URI ??= "mongodb://127.0.0.1:1/unused";
process.env.MONGODB_DB ??= `jobpilot_test_${Date.now()}`;
process.env.DAILY_APPROVAL_CAP ??= "3";
process.env.FIREBASE_PROJECT_ID ??= "jobpilot-test";

// Minimal cookie jar standing in for next/headers outside a Next request scope.
export const cookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name)! } : undefined),
    set: (name: string, value: string) => void cookieJar.set(name, value),
    delete: (name: string) => void cookieJar.delete(name),
  }),
}));
