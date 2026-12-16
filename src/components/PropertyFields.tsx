import { fieldsFor, propertyName, PROPERTY_TYPES, type ListingDetails } from "@/lib/property-types";

export function PropertyFields({
  type,
  details,
  change,
  shared = false,
}: {
  type: string;
  details: ListingDetails;
  change: (type: string, values: ListingDetails) => void;
  shared?: boolean;
}) {
  const input =
    "mt-1 w-full rounded-lg bg-background border border-input px-3 py-2 text-sm text-foreground focus:ring-2 focus:ring-ring/40";
  return (
    <fieldset className="space-y-3 rounded-xl border border-border bg-muted/30 p-3">
      <label className="block text-xs font-medium">
        Property type *
        <select
          className={input}
          required
          value={type}
          onChange={(event) => change(event.target.value, {})}
        >
          <option value="" disabled>
            Select property type
          </option>
          {PROPERTY_TYPES.map((key) => (
            <option key={key} value={key}>
              {propertyName(key)}
            </option>
          ))}
        </select>
      </label>
      {shared && (
        <p className="text-xs text-muted-foreground">Applies to all units in this property.</p>
      )}
      {fieldsFor(type).map(({ key, label, options }) => {
        const onChange = (value: string) => change(type, { ...details, [key]: value });
        return (
          <label className="block text-xs font-medium" key={key}>
            {label} *
            {options ? (
              <select
                className={input}
                required
                value={details[key] ?? ""}
                onChange={(e) => onChange(e.target.value)}
              >
                <option value="" disabled>
                  Select an option
                </option>
                {options.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            ) : (
              <input
                className={input}
                type="number"
                min="0.01"
                step="0.01"
                max="999999999.99"
                inputMode="decimal"
                required
                value={details[key] ?? ""}
                onChange={(e) => onChange(e.target.value)}
              />
            )}
          </label>
        );
      })}
    </fieldset>
  );
}
