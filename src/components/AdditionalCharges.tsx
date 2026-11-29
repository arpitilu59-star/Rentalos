import { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  AdditionalCharges as Schema,
  chargesTotal,
  type AdditionalCharge,
} from "@/lib/additional-charges";

export function AdditionalCharges({
  value,
  onChange,
}: {
  value: AdditionalCharge[];
  onChange: (rows: AdditionalCharge[]) => void;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const open = (index: number) => {
    setEditing(index);
    setLabel(value[index]?.label ?? "");
    setAmount(value[index]?.amount?.toString() ?? "");
    setError("");
  };
  const save = () => {
    if (editing === null) return;
    if (!amount.trim()) {
      setError("Enter an amount.");
      return;
    }
    const next = [...value];
    next[editing] = { label, amount: Number(amount) };
    const result = Schema.safeParse(next);
    if (!result.success) {
      setError(result.error.issues[0].message);
      return;
    }
    onChange(result.data);
    setEditing(null);
  };
  return (
    <section
      className="rounded-2xl border border-border bg-muted/30 p-4"
      aria-label="Additional charges"
    >
      <div className="flex items-center justify-between gap-3">
        <h4 className="font-semibold">Additional charges</h4>
        <button
          type="button"
          onClick={() => open(value.length)}
          disabled={value.length >= 50}
          aria-label="Add additional charge"
          className="inline-flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground"
        >
          <Plus size={20} />
        </button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Monthly charges for this room, added to each new bill. Add Wi-Fi, parking or any other
        charge.
      </p>
      <ul className="mt-3 space-y-2">
        {value.map((row, i) => (
          <li key={i} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 break-words text-sm">{row.label}</span>
            <span className="text-sm tabular-nums">₹{row.amount.toLocaleString("en-IN")}</span>
            <button
              type="button"
              aria-label={`Edit ${row.label}`}
              onClick={() => open(i)}
              className="p-3"
            >
              <Pencil size={15} />
            </button>
            <button
              type="button"
              aria-label={`Remove ${row.label}`}
              onClick={() => onChange(value.filter((_, j) => j !== i))}
              className="p-3 text-destructive"
            >
              <Trash2 size={15} />
            </button>
          </li>
        ))}
      </ul>
      {value.length > 0 && (
        <p className="mt-2 border-t border-border pt-3 text-sm font-semibold">
          Additional total: ₹{chargesTotal(value).toLocaleString("en-IN")}/month
        </p>
      )}
      <Dialog
        open={editing !== null}
        onOpenChange={(v) => {
          if (!v) setEditing(null);
        }}
      >
        <DialogContent>
          <DialogTitle>
            {editing === value.length ? "Add additional charge" : "Edit additional charge"}
          </DialogTitle>
          <DialogDescription>Enter the charge name and its monthly amount.</DialogDescription>
          <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-3">
            <label className="text-sm">
              Charging for
              <input
                autoFocus
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                maxLength={80}
                placeholder="e.g. Wi-Fi"
                className="mt-2 w-full rounded-lg border border-input bg-background p-3"
              />
            </label>
            <label className="text-sm">
              Amount (₹)
              <input
                type="number"
                min="0"
                max="1000000"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-2 w-full rounded-lg border border-input bg-background p-3"
              />
            </label>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-lg border px-4 py-3"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              className="rounded-lg bg-primary px-4 py-3 text-primary-foreground"
            >
              Save charge
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
