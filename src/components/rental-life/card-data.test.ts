import { expect, it, describe } from "vitest";
import { type Listing, terms, positions, money } from "./card-data";
const property = { city: null, name: "House", property_type: "pg" };
const room: Listing = { id: "a", rent_amount: 6000, myr_photos: null, properties: property };
describe("Public card data", () => {
  it("never infers rent basis or zero charges from a property category", () => {
    for (const type of ["pg", "apartment", null]) {
      const { unit, fields } = terms({ ...room, properties: { ...property, property_type: type } });
      expect(unit).toBeNull();
      expect(fields["Listed deposit"]).toBe("Not listed");
      expect(fields["Fixed monthly cost"]).toBe("Check terms");
    }
    expect(money(null)).toBe("Not listed");
    expect(money(0)).toBe("₹0");
    expect(money(12000000)).toBe("₹1,20,00,000");
  });
  it("keeps metered charges, deposits and inactive charges out of monthly costs", () => {
    const r = {
      ...room,
      properties: { ...property, listing_details: { rent_basis: "bed" } },
      myr_deposit: 5000,
      electricity_per_unit: 10,
      water_per_person: 150,
      cleaning_amount: 250,
      additional_charges: [
        { label: "WiFi", amount: 50 },
        { label: "Old", amount: 500, active: false },
      ],
    };
    expect(terms(r).fields["Fixed monthly cost"]).toBe("₹6,300");
    expect(
      terms({ ...r, properties: { ...property, listing_details: { rent_basis: "home" } } }).unit,
    ).toBe("home");
  });
  it("keeps just the centre and its actual neighbours", () => {
    for (const n of [1, 2, 3, 60])
      for (let i = 0; i < n; i++) {
        const ids = positions(n, i);
        expect(new Set(ids).size).toBe(Math.min(n, 3));
        expect(ids).toContain(i);
        expect(ids.every((id) => id >= 0 && id < n)).toBe(true);
      }
  });
});
