import { MongoClient, type Db } from "mongodb";
import { env } from "./env";

declare global {
  // eslint-disable-next-line no-var
  var __jobpilotMongo: { client: MongoClient; ready: Promise<Db> } | undefined;
}

async function ensureIndexes(db: Db) {
  // Jobs used to be unique per user; now each filter keeps its own copy. Drop the old index once.
  await db.collection("jobs").dropIndex("userId_1_fingerprint_1").catch(() => undefined);
  await Promise.all([
    db.collection("users").createIndex({ uidIndex: 1 }, { unique: true }),
    db.collection("resumes").createIndex({ userId: 1 }, { unique: true }),
    db.collection("preferences").createIndex({ userId: 1 }, { unique: true }),
    db.collection("searches").createIndex({ userId: 1, createdAt: -1 }),
    db.collection("jobs").createIndex({ userId: 1, filterId: 1, fingerprint: 1 }, { unique: true }),
    db.collection("jobs").createIndex({ userId: 1, score: -1 }),
    db.collection("jobs").createIndex({ userId: 1, filterId: 1, status: 1, score: -1 }),
    db.collection("jobs").createIndex({ searchIds: 1 }),
    db.collection("filters").createIndex({ userId: 1, nameKey: 1 }, { unique: true }),
    db.collection("filters").createIndex({ dailyAutoSearch: 1 }),
    db.collection("searches").createIndex({ userId: 1, filterId: 1, createdAt: -1 }),
    db.collection("audit").createIndex({ userId: 1, at: -1 }),
    db.collection("rate_limits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection("search_candidates").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection("search_candidates").createIndex({ searchId: 1 }),
    db.collection("searches").createIndex({ status: 1, nextRunAt: 1 }),
    db.collection("ext_tokens").createIndex({ tokenHash: 1 }, { unique: true }),
    db.collection("ext_tokens").createIndex({ userId: 1 }, { unique: true }),
    db.collection("applicant_profiles").createIndex({ userId: 1 }, { unique: true }),
  ]);
}

/** One pooled client per server instance (survives hot reload and warm serverless invocations). */
export function getDb(): Promise<Db> {
  if (!globalThis.__jobpilotMongo) {
    const { MONGODB_URI, MONGODB_DB } = env();
    const client = new MongoClient(MONGODB_URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
      appName: "jobpilot",
    });
    const ready = client.connect().then(async (c) => {
      const db = c.db(MONGODB_DB);
      await ensureIndexes(db);
      return db;
    });
    ready.catch(() => {
      globalThis.__jobpilotMongo = undefined;
    });
    globalThis.__jobpilotMongo = { client, ready };
  }
  return globalThis.__jobpilotMongo.ready;
}

export async function closeDb() {
  if (globalThis.__jobpilotMongo) {
    await globalThis.__jobpilotMongo.client.close();
    globalThis.__jobpilotMongo = undefined;
  }
}
