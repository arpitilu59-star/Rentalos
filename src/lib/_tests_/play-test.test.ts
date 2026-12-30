import { describe, expect, it } from "vitest";
import { internalApps, testingLinks } from "../play-test";
import { signupAddressIssue } from "../signup-address";
import vc from "../../../vercel.json";
import tenant from "../../../mobile/app.json";
import partner from "../../../landlord/app.json";
describe("internal testing links", () => {
  it.each(internalApps)("keeps $role on the right track and package", (app) => {
    const l = testingLinks(app);
    expect(app.package).toBe((app.role === "tenant" ? tenant : partner).expo.android.package);
    const config = (app.role === "tenant" ? tenant : partner).expo;
    expect(app.build).toBeLessThanOrEqual(config.android.versionCode);
    if (app.build === config.android.versionCode) expect(app.release).toBe(config.version);
    expect(l.closed).toBe("https://play.google.com/apps/testing/" + app.package);
    expect(app.track).toMatch(/^\d{19}$/);
    expect(vc.redirects.find((r) => r.source === "/test/" + app.role)?.destination).toBe(l.invite);
    expect(l.android).toContain("package=com.android.vending;");
    expect(l.android).toContain("S.browser_fallback_url=" + encodeURIComponent(l.listing));
    expect(new URL(l.listing).searchParams.get("id")).toBe(app.package);
  });
});
describe("signup verification addresses", () => {
  it.each([" user+myqa@gmail.com ", "owner@rentalos.in", "abc@myexample.com"])(
    "allows %s",
    (input) => expect(signupAddressIssue(input)).toBeNull(),
  );
  it.each(["", "a@domain", "owner@EXAMPLE.COM", "user@sub.example.net", "u@demo.invalid"])(
    "catches unreachable sample %s",
    (input) => expect(signupAddressIssue(input)).toBeTruthy(),
  );
});
