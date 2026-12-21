import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/password";

describe("password hashing (scrypt)", () => {
  it("produces a salted, self-describing hash that verifies the right password", () => {
    const hash = hashPassword("Admin123!");
    expect(hash.startsWith("scrypt$16384$8$1$")).toBe(true);
    expect(hash).not.toContain("Admin123!");
    expect(verifyPassword("Admin123!", hash)).toBe(true);
    expect(verifyPassword("admin123!", hash)).toBe(false);
    expect(verifyPassword("", hash)).toBe(false);
  });

  it("uses a fresh salt for every hash", () => {
    const a = hashPassword("same-password");
    const b = hashPassword("same-password");
    expect(a).not.toBe(b);
    expect(verifyPassword("same-password", a)).toBe(true);
    expect(verifyPassword("same-password", b)).toBe(true);
  });

  it("supports unicode and long passphrases", () => {
    const passphrase = "सही-घोड़ा-बैटरी-स्टेपल-🚀-" + "x".repeat(200);
    const hash = hashPassword(passphrase);
    expect(verifyPassword(passphrase, hash)).toBe(true);
    expect(verifyPassword(passphrase + "!", hash)).toBe(false);
  });

  it("rejects empty or non-string passwords on hash", () => {
    expect(() => hashPassword("")).toThrow(RangeError);
    expect(() => hashPassword(null as unknown as string)).toThrow(RangeError);
  });

  it("returns false for malformed or unsafe stored hashes", () => {
    const valid = hashPassword("secret");
    const parts = valid.split("$");

    expect(verifyPassword("secret", "")).toBe(false);
    expect(verifyPassword("secret", "plain-text")).toBe(false);
    expect(verifyPassword("secret", "bcrypt$whatever")).toBe(false);
    expect(verifyPassword("secret", parts.slice(0, 5).join("$"))).toBe(false);
    // Non-power-of-two N, out-of-range r/p, and missing salt/key segments.
    expect(
      verifyPassword(
        "secret",
        ["scrypt", "1000", "8", "1", parts[4], parts[5]].join("$"),
      ),
    ).toBe(false);
    expect(
      verifyPassword(
        "secret",
        ["scrypt", "16384", "0", "1", parts[4], parts[5]].join("$"),
      ),
    ).toBe(false);
    expect(
      verifyPassword(
        "secret",
        ["scrypt", "16384", "8", "99", parts[4], parts[5]].join("$"),
      ),
    ).toBe(false);
    expect(
      verifyPassword("secret", ["scrypt", "16384", "8", "1", "", parts[5]].join("$")),
    ).toBe(false);
    // A valid-format hash with a bogus key length fails cleanly.
    expect(
      verifyPassword(
        "secret",
        ["scrypt", "16384", "8", "1", parts[4], "AAAA"].join("$"),
      ),
    ).toBe(false);
    // Parameters within range but needing more memory than allowed → caught.
    expect(
      verifyPassword(
        "secret",
        ["scrypt", "1048576", "8", "1", parts[4], parts[5]].join("$"),
      ),
    ).toBe(false);
  });

  it("treats non-string input as a failed verification", () => {
    expect(verifyPassword(null as unknown as string, hashPassword("x"))).toBe(false);
    expect(verifyPassword("x", null as unknown as string)).toBe(false);
  });
});
