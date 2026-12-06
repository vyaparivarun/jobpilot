import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setFirebaseKeysForTests, verifyFirebaseIdToken } from "@/lib/firebaseAuth";
import { firebaseTestKeys, firebaseToken } from "./helpers";

describe("Firebase Google ID token verification", () => {
  beforeAll(async () => setFirebaseKeysForTests((await firebaseTestKeys()).jwks));
  afterAll(() => setFirebaseKeysForTests(null));

  it("accepts a fresh, verified Google token", async () => {
    const id = await verifyFirebaseIdToken(await firebaseToken({ email: "Varun@Example.com" }));
    expect(id).toEqual({ uid: "google-uid-varun", email: "varun@example.com", name: "Test User" });
  });
  it.each([
    ["wrong project", () => firebaseToken({}, { project: "other" }), /could not be verified/],
    ["email/password provider", () => firebaseToken({ firebase: { sign_in_provider: "password" } }), /Only Google/],
    ["anonymous provider", () => firebaseToken({ firebase: { sign_in_provider: "anonymous" } }), /Only Google/],
    ["unverified email", () => firebaseToken({ email_verified: false }), /not verified/],
    ["old sign-in", () => firebaseToken({}, { authAgeSec: 3600 }), /expired/],
  ])("rejects %s", async (_n, make, msg) => {
    await expect(verifyFirebaseIdToken(await make())).rejects.toThrow(msg);
  });
  it("rejects tampered and garbage tokens", async () => {
    const t = await firebaseToken();
    const [h, p, sig] = t.split(".");
    const forged = JSON.parse(Buffer.from(p!, "base64url").toString());
    forged.sub = "attacker";
    await expect(verifyFirebaseIdToken(`${h}.${Buffer.from(JSON.stringify(forged)).toString("base64url")}.${sig}`)).rejects.toThrow();
    await expect(verifyFirebaseIdToken("not.a.jwt")).rejects.toThrow();
  });
});
