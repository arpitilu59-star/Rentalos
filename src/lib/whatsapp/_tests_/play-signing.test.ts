import { test, expect } from "vitest";
import { apps, trustedRelease } from "../device.server";
for (const role of ["tenant", "landlord"] as const)
  test("Official Android releases for " + role, () => {
    const app = apps[role],
      other = apps[role === "tenant" ? "landlord" : "tenant"];
    expect(trustedRelease(role, app.name, 16, app.play)).toBe(true);
    expect(trustedRelease(role, app.name, 14, app.signer)).toBe(true);
    expect(trustedRelease(role, app.name, 15, app.play)).toBe(false);
    expect(trustedRelease(role, app.name, 17, app.play)).toBe(true);
    expect(trustedRelease(role, app.name, 18, app.play)).toBe(true);
    expect(trustedRelease(role, app.name, 18, app.signer)).toBe(true);
    expect(trustedRelease(role, app.name, 18, other.play)).toBe(false);
    expect(trustedRelease(role, app.name, 19, app.play)).toBe(true);
    expect(trustedRelease(role, app.name, 19, app.signer)).toBe(true);
    expect(trustedRelease(role, app.name, 19, other.play)).toBe(false);
    expect(trustedRelease(role, app.name, 20, app.play)).toBe(true);
    expect(trustedRelease(role, app.name, 20, app.signer)).toBe(true);
    expect(trustedRelease(role, app.name, 20, other.play)).toBe(false);
    expect(trustedRelease(role, other.name, 20, app.play)).toBe(false);
    expect(trustedRelease(role, app.name, 21, app.play)).toBe(true);
    expect(trustedRelease(role, app.name, 21, app.signer)).toBe(true);
    expect(trustedRelease(role, app.name, 21, other.play)).toBe(false);
    expect(trustedRelease(role, other.name, 21, app.play)).toBe(false);
    expect(trustedRelease(role, app.name, 22, app.play)).toBe(true);
    expect(trustedRelease(role, app.name, 22, app.signer)).toBe(true);
    expect(trustedRelease(role, app.name, 22, other.play)).toBe(false);
    expect(trustedRelease(role, other.name, 22, app.play)).toBe(false);
    expect(trustedRelease(role, app.name, 23, app.play)).toBe(true);
    expect(trustedRelease(role, app.name, 23, app.signer)).toBe(true);
    expect(trustedRelease(role, app.name, 23, other.play)).toBe(false);
    expect(trustedRelease(role, other.name, 23, app.play)).toBe(false);
    expect(trustedRelease(role, app.name, 24, app.play)).toBe(false);
    expect(trustedRelease(role, app.name, 16, other.play)).toBe(false);
    expect(trustedRelease(role, other.name, 16, app.play)).toBe(false);
    expect(trustedRelease(role, app.name, 16, "0".repeat(64))).toBe(false);
  });
