import { describe, expect, it } from "vitest";
import { blindIndex, decryptBuffer, decryptString, encryptBuffer, encryptString, hmacSha256Hex, safeEqual } from "@/lib/crypto";

describe("field-level encryption", () => {
  it("round-trips strings and buffers", () => {
    expect(decryptString(encryptString("varun@example.com"))).toBe("varun@example.com");
    const buf = Buffer.from([0, 1, 2, 255]);
    expect(decryptBuffer(encryptBuffer(buf)).equals(buf)).toBe(true);
  });
  it("uses a fresh IV every time (no deterministic ciphertext)", () => {
    expect(encryptString("same")).not.toBe(encryptString("same"));
  });
  it("detects tampering via the GCM auth tag", () => {
    const token = encryptString("secret resume text");
    const parts = token.split(".");
    const ct = Buffer.from(parts[3]!, "base64url");
    ct[0] = ct[0]! ^ 0xff;
    parts[3] = ct.toString("base64url");
    expect(() => decryptString(parts.join("."))).toThrow();
  });
  it("rejects unknown formats", () => {
    expect(() => decryptString("plaintext")).toThrow(/Unsupported/);
  });
  it("blind index is stable and case/space-insensitive", () => {
    expect(blindIndex(" User@Example.com ")).toBe(blindIndex("user@example.com"));
    expect(blindIndex("a@b.co")).not.toBe(blindIndex("c@d.co"));
  });
  it("hmac + constant-time compare", () => {
    const a = hmacSha256Hex("k", "x");
    expect(safeEqual(a, hmacSha256Hex("k", "x"))).toBe(true);
    expect(safeEqual(a, hmacSha256Hex("k", "y"))).toBe(false);
    expect(safeEqual(a, "short")).toBe(false);
  });
});
