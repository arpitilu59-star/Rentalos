export type CostInput = {
  rent_amount: number;
  myr_deposit: number | null;
  electricity_per_unit?: number | null;
  cleaning_amount?: number | null;
  water_per_person?: number | null;
  additional_charges?: { label: string; amount: number }[] | null;
};
const money = (n: number) => "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
export function rentalCost(r: CostInput) {
  const additions = (r.additional_charges ?? []).filter((c) => Number(c.amount) > 0);
  const charges = additions.map((c) => [c.label, money(c.amount)] as const);
  const rent = Math.round(Number(r.rent_amount) * 100);
  const hold = 500;
  if (Number(r.cleaning_amount) > 0) charges.push(["Cleaning", money(Number(r.cleaning_amount))]);
  const lines = [
    ["One month’s rent in advance", money(rent / 100)],
    ["RentalOS refundable hold (when enabled)", money(hold)],
    ["Landlord security deposit", money(0)],
    ...charges.map(([name, value]) => [name + " · billed later", value]),
  ];
  if (Number(r.water_per_person) > 0)
    lines.push(["Water per person", money(Number(r.water_per_person))]);
  if (Number(r.electricity_per_unit) > 0)
    lines.push(["Electricity per unit", money(Number(r.electricity_per_unit))]);
  const total = rent / 100;
  return { lines, total, caption: money(total) };
}
