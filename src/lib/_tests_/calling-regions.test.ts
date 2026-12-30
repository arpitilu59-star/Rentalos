import { expect, it } from "vitest";
import { normalizeLoginPhone, searchRegions, regions } from "../calling-regions";
import { readFileSync } from "node:fs";
import { getCountries, getCountryCallingCode } from "libphonenumber-js/min";
it("includes every supported territory and preserves shared dial codes", () => {
  expect(regions).toHaveLength(getCountries().length);
  for (const iso of getCountries())
    expect(regions.find((c) => c.iso === iso)?.dial).toBe("+" + getCountryCallingCode(iso));
  expect(searchRegions("+1").map((r) => r.iso)).toEqual(expect.arrayContaining(["US", "CA"]));
  expect(searchRegions("united king")[0].iso).toBe("GB");
  for (const base of ["mobile", "landlord"]) {
    for (const filename of ["calling-regions.ts", "calling-regions.json", "use-reverse-login.ts"]) {
      const source = (prefix: string) =>
        readFileSync(prefix + "src/lib/" + filename, "utf8").replaceAll("\r", "");
      expect(source(base + "/")).toBe(source(""));
    }
  }
});
it("accepts local numbers and pasted international numbers without adding duplicate prefixes", () => {
  expect(normalizeLoginPhone("98765 43210", "IN")).toBe("+919876543210");
  expect(normalizeLoginPhone("020 7946 0018", "GB")).toBe("+442079460018");
  expect(normalizeLoginPhone("+44 20 7946 0018", "IN")).toBe("+442079460018");
  expect(normalizeLoginPhone("001 202 555 0189", "IN")).toBe("+12025550189");
  expect(normalizeLoginPhone("06 6982 1234", "IT")).toBe("+390669821234");
  expect(normalizeLoginPhone("123", "IN")).toBeNull();
  expect(normalizeLoginPhone("9876543210 ext 123", "IN")).toBeNull();
});
