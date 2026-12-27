import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { MessageCircle, ChevronDown, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

type Row = {
  name: string;
  room: string;
  property: string;
  suffix: string | null;
  linked: boolean;
  stage: string;
  snapshot: string;
};
type Report = { rows: Row[]; enabled: boolean; queued: number };
const labels: Record<string, string> = {
  eligible: "Ready",
  unavailable: "Unavailable",
  invalid: "Check number",
  pg: "See PG invitations",
  duplicate: "Same number",
  queued: "Queued",
  sending: "Sending",
  sent: "Accepted by WhatsApp",
  delivered: "Delivered",
  read: "Read",
  unknown: "Delivery unconfirmed",
  failed: "Failed",
  cancelled: "Cancelled",
};

export function TenantInvites() {
  const [open, setOpen] = useState(false),
    [data, setData] = useState<Report>(),
    [selected, setSelected] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const lock = useRef(false);
  const ready = data?.rows.filter((r) => r.stage === "eligible") ?? [];
  const canSend = !!data?.enabled && !busy;
  async function run(send = false) {
    if (lock.current || (send && (!canSend || !selected.length))) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      if (!token) throw Error();
      const result = await fetch("/api/app/tenant-access/" + (send ? "queue" : "list"), {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify(send ? { requested: true, snapshots: selected } : {}),
        signal: AbortSignal.timeout(30000),
      });
      if (!result.ok) throw Error();
      const report: Report = await result.json();
      if (!Array.isArray(report.rows)) throw Error();
      setData(report);
      if (send)
        setMessage(
          report.queued +
            " added to the queue. Check each status below. Unchanged or duplicate requests are skipped.",
        );
    } catch {
      setData(undefined);
      setMessage("Could not confirm status. Refresh before trying again.");
    } finally {
      setSelected([]);
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="mb-5 rounded-2xl border bg-card text-card-foreground">
      <button
        type="button"
        className="flex w-full items-center gap-3 p-4 text-left font-semibold"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          if (!open) void run();
        }}
      >
        <MessageCircle className="size-5 shrink-0 text-emerald-600" />
        Invite tenants on WhatsApp
        <ChevronDown className={"ml-auto size-5 " + (open ? "rotate-180" : "")} />
      </button>
      {open && (
        <div className="space-y-3 border-t p-4 text-sm">
          <p>
            RentalOS sends one portal link per number across all your properties. Linked tenants can
            sign in directly. A link never assigns a room.
          </p>
          <div className="flex items-center justify-between gap-3">
            <strong>
              {data
                ? ready.length + " ready · " + data.rows.length + " active"
                : "Invitation status"}
            </strong>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void run()}
            >
              <RefreshCw className="size-4" />
              Refresh
            </Button>
          </div>
          {data && !data.enabled && (
            <p className="rounded-xl bg-muted p-3">
              WhatsApp sending is awaiting setup or template approval. No messages will be queued.{" "}
              <a href="/tenant-access.html" className="underline">
                View the portal link
              </a>
            </p>
          )}
          {data && data.rows.length > 0 && (
            <>
              <p>
                Select only tenants who asked for this link on WhatsApp. Each selection records your
                confirmation.
              </p>
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  className="size-4"
                  disabled={!canSend || !ready.length || ready.length > 500}
                  checked={ready.length > 0 && selected.length === ready.length}
                  onChange={(e) =>
                    setSelected(e.target.checked ? ready.map((r) => r.snapshot) : [])
                  }
                />
                All eligible tenants requested this link
              </label>
              <div className="max-h-72 divide-y overflow-y-auto">
                {data.rows.map((r) => (
                  <label className="flex items-center gap-3 py-3" key={r.snapshot}>
                    <input
                      type="checkbox"
                      className="size-4 shrink-0"
                      disabled={
                        !canSend ||
                        r.stage !== "eligible" ||
                        (selected.length >= 500 && !selected.includes(r.snapshot))
                      }
                      checked={selected.includes(r.snapshot)}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked
                            ? [...selected, r.snapshot]
                            : selected.filter((x) => x !== r.snapshot),
                        )
                      }
                    />
                    <span className="min-w-0 flex-1 break-words">
                      <b>{r.name}</b> {r.suffix ? " · •••• " + r.suffix : ""}
                      <span className="block text-muted-foreground">
                        {r.property} · {r.room} · {r.linked ? "Linked" : "Not linked"}
                      </span>
                    </span>
                    <span className="max-w-[36%] text-right text-xs font-medium">
                      {r.stage === "read" && <span aria-hidden="true" className="text-sky-600 dark:text-sky-400">✓✓ </span>}
                      {labels[r.stage] ?? "Unavailable"}
                    </span>
                  </label>
                ))}
              </div>
              <Button
                type="button"
                disabled={!canSend || !selected.length}
                onClick={() => void run(true)}
              >
                Send joining link ({selected.length})
              </Button>
            </>
          )}
          <div role="status">{busy ? "Checking invitations…" : message}</div>
        </div>
      )}
    </section>
  );
}
