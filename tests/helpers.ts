import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet, type JWK } from "jose";
import { PDFDocument, StandardFonts } from "pdf-lib";

export const SAMPLE_RESUME_LINES = [
  "Priya Sharma",
  "Senior Program Manager, Acme Retail (2019 - 2024)",
  "Led launch of seller onboarding portal used by 12,000 sellers, cutting onboarding time by 35%",
  "Managed a team of 8 analysts and partnered with engineering on SQL dashboards in Tableau",
  "Owned weekly business reviews for a $40M category with VP stakeholders",
  "Ran 15 A/B experiments on checkout flow, improving conversion by 4.2%",
  "Education: B.Tech Computer Science, Delhi Technological University, 2018",
  "Skills: SQL, Tableau, Python, JIRA, stakeholder management, product roadmaps",
];

export async function makePdf(lines = SAMPLE_RESUME_LINES, opts: { extra?: string } = {}): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  let y = 740;
  for (const l of lines) {
    page.drawText(l, { x: 40, y, size: 10, font });
    y -= 18;
  }
  if (opts.extra) doc.setSubject(opts.extra);
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

export function fileFrom(buf: Buffer, name = "resume.pdf", type = "application/pdf") {
  return new File([new Uint8Array(buf)], name, { type });
}

// ---- Fake Firebase issuer for tests ----
let keyPair: Awaited<ReturnType<typeof generateKeyPair>> | null = null;
export async function firebaseTestKeys() {
  keyPair ??= await generateKeyPair("RS256");
  const jwk: JWK = { ...(await exportJWK(keyPair.publicKey)), kid: "test-kid", alg: "RS256", use: "sig" };
  return { jwks: createLocalJWKSet({ keys: [jwk] }), privateKey: keyPair.privateKey };
}

export async function firebaseToken(claims: Record<string, unknown> = {}, opts: { project?: string; uid?: string; authAgeSec?: number } = {}) {
  const { privateKey } = await firebaseTestKeys();
  const project = opts.project ?? process.env.FIREBASE_PROJECT_ID!;
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ email: "varun@example.com", email_verified: true, name: "Test User", auth_time: now - (opts.authAgeSec ?? 5), firebase: { sign_in_provider: "google.com" }, ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "test-kid" })
    .setIssuer(`https://securetoken.google.com/${project}`)
    .setAudience(project)
    .setSubject(opts.uid ?? "google-uid-varun")
    .setIssuedAt(now - 5)
    .setExpirationTime(now + 3600)
    .sign(privateKey);
}
