import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { editSurvey, type FormEdit } from "@/lib/community.functions";
import { formSchema } from "@/lib/community-validation";
import { formUrl, kinds, type SurveyForm, type Pair, type Question } from "@/lib/community";

const field = "w-full rounded-xl border border-border bg-background px-3 py-2 text-sm min-w-0";
const btn =
  "rounded-full border border-border py-2 px-4 text-sm hover:bg-accent disabled:opacity-50";
const primary =
  "rounded-full bg-primary text-primary-foreground py-2 px-4 text-sm font-semibold disabled:opacity-50";
function ist(value: string | null) {
  return value ? new Date(Date.parse(value) + 330 * 60000).toISOString().slice(0, 16) : "";
}
function utc(value: string) {
  return value ? new Date(value + ":00+05:30").toISOString() : null;
}

export function SurveyManager({
  forms,
  current,
  choose,
}: {
  forms: SurveyForm[];
  current: SurveyForm;
  choose: (id: string) => void;
}) {
  const save = useServerFn(editSurvey);
  const client = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState("");
  const [start, setStart] = useState(ist(current.starts_at)),
    [end, setEnd] = useState(ist(current.ends_at));
  const bad = !!start && !!end && start >= end;
  const dirty = start !== ist(current.starts_at) || end !== ist(current.ends_at);
  const future = !!current.starts_at && Date.parse(current.starts_at) > Date.now();
  const expired = !!current.ends_at && Date.parse(current.ends_at) <= Date.now();
  const state = !current.accepting
    ? "Closed"
    : expired
      ? "Ended"
      : future
        ? "Scheduled"
        : "Accepting responses";
  const change = useMutation({
    mutationFn: (data: FormEdit) => save({ data }),
    onSuccess: async (id) => {
      setCreating(false);
      choose(id);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["community-inbox"] }),
        client.invalidateQueries({ queryKey: ["survey"] }),
      ]);
    },
  });
  const busy = change.isPending;
  const act = (action: Exclude<FormEdit["action"], "create" | "schedule">) =>
    change.mutate({ id: current.id, action });
  const link = formUrl(current.id);
  return (
    <div className="rounded-2xl bg-muted/40 border border-border p-4 space-y-4">
      <div className="flex justify-between items-end flex-wrap gap-3">
        <label className="flex-1 min-w-0 block space-y-2">
          <span className="font-semibold text-sm">Survey or form</span>
          <select
            className={field}
            value={current.id}
            disabled={busy}
            onChange={(e) => choose(e.target.value)}
          >
            {forms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.featured ? "Home · " : ""}
                {f.title}
              </option>
            ))}
          </select>
        </label>
        <button className={primary} onClick={() => setCreating((v) => !v)}>
          {creating ? "Close builder" : "+ Create form"}
        </button>
      </div>
      {creating ? (
        <Builder busy={busy} create={(form) => change.mutate({ action: "create", form })} />
      ) : (
        <>
          <p className="font-medium text-sm">
            {state} · {current.featured ? "Homepage and /survey" : "Separate link"} ·{" "}
            {current.popup ? "Popup enabled" : "Popup off"}
          </p>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="min-w-0 text-sm">
              Start in India (IST)
              <input
                className={field}
                type="datetime-local"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label className="min-w-0 text-sm">
              End in India (IST)
              <input
                className={field}
                type="datetime-local"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            Blank dates mean no time limit. Closing stops responses through every link. Turning off
            the popup keeps the form open.
          </p>
          {bad && <p role="alert">The end must be after the start.</p>}
          <div className="flex gap-2 flex-wrap">
            <button
              disabled={!dirty || bad || busy}
              className={primary}
              onClick={() =>
                change.mutate({
                  action: "schedule",
                  id: current.id,
                  starts_at: utc(start),
                  ends_at: utc(end),
                })
              }
            >
              Save dates
            </button>
            <button
              className={btn}
              disabled={busy || dirty}
              onClick={() => act(current.accepting ? "pause" : "open")}
            >
              {current.accepting ? "Close form" : "Open form"}
            </button>
            {current.featured ? (
              <button
                className={btn}
                disabled={busy || dirty || !current.accepting}
                onClick={() => act(current.popup ? "hide" : "show")}
              >
                {current.popup ? "Turn off popup" : "Turn on popup"}
              </button>
            ) : (
              <button
                disabled={busy || dirty}
                className={btn}
                onClick={() => {
                  if (
                    confirm(
                      "Use this form on the homepage and /survey? This will open it, turn off the old popup and preserve all answers. You can then turn on its popup.",
                    )
                  )
                    act("feature");
                }}
              >
                Use on homepage
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <a
              className="underline text-sm [overflow-wrap:anywhere]"
              href={link}
              target="_blank"
              rel="noreferrer"
            >
              {link}
            </a>
            <button
              className={btn}
              onClick={() =>
                navigator.clipboard.writeText(link).then(
                  () => setCopied("Copied"),
                  () => setCopied("Select the link to copy"),
                )
              }
            >
              {copied || "Copy link"}
            </button>
          </div>
          <div className="space-y-2 border-t border-border pt-3">
            <p className="text-sm font-semibold">
              Android notification · RentalOS and RentalOS Partner
            </p>
            <p className="text-xs text-muted-foreground">
              One invitation per form to users with registered app devices, subject to their
              notification settings. The queue runs every minute while the form is open.
            </p>
            {current.notified_at ? (
              <p className="text-sm">Queued at {ist(current.notified_at).replace("T", " ")} IST</p>
            ) : current.notify_once ? (
              <button className={btn} disabled={busy} onClick={() => act("cancel")}>
                Cancel scheduled notification
              </button>
            ) : (
              <button
                className={btn}
                disabled={busy || dirty || expired || !current.accepting}
                onClick={() => {
                  if (
                    confirm(
                      "Send one invitation to both apps " +
                        (future ? "at the start time" : "on the next queue run") +
                        "? You cannot recall a delivered notification.",
                    )
                  )
                    act("notify");
                }}
              >
                {future ? "Notify apps at start" : "Notify apps once"}
              </button>
            )}
          </div>
        </>
      )}
      {change.isError && (
        <p role="alert" className="text-destructive">
          Could not save. Refresh the form status and check your admin access.
        </p>
      )}
      {change.isSuccess && (
        <p role="status" className="text-sm">
          Saved.
        </p>
      )}
    </div>
  );
}

type Draft = { kind: Question["kind"]; required: boolean; label: Pair; options: Pair };
function blank(): Draft {
  return { kind: "text", required: true, label: ["", ""], options: ["", ""] };
}
function Builder({
  busy,
  create,
}: {
  busy: boolean;
  create: (f: Extract<FormEdit, { action: "create" }>["form"]) => void;
}) {
  const [fields, setFields] = useState<Draft[]>([blank()]);
  const [error, setError] = useState("");
  const update = (i: number, p: Partial<Draft>) =>
    setFields((items) => items.map((item, j) => (i === j ? { ...item, ...p } : item)));
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const data = Object.fromEntries(new FormData(e.currentTarget).entries());
    const questions = fields.map((f, i) => {
      const options: Record<string, Pair> = {};
      if (f.kind === "select" || f.kind === "radio") {
        const [en, hi] = f.options.map((o) =>
          o
            .split("\n")
            .map((x) => x.trim())
            .filter(Boolean),
        );
        for (let j = 0; j < Math.max(en.length, hi.length); j++)
          options["o" + j] = [en[j] || "", hi[j] || ""];
      }
      return { key: "q" + i, label: f.label, kind: f.kind, required: f.required, options };
    });
    const result = formSchema.safeParse({ ...data, questions });
    if (!result.success) {
      setError(
        "Use both languages for each question and 2–20 matching choices, one per line. Limit each choice to 150 characters.",
      );
      return;
    }
    create(result.data);
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <h3 className="font-semibold">New private form</h3>
      <p className="text-sm">
        Write each version in its own language. Do not request passwords, OTPs, card numbers or
        identity documents. New forms start closed.
      </p>
      <div className="grid sm:grid-cols-2 gap-3">
        {["English", "हिन्दी"].map((l, n) => (
          <div key={l} className="space-y-2">
            <label className="text-sm">
              Title · {l}
              <input
                className={field}
                required
                name={n ? "title_hi" : "title"}
                minLength={2}
                maxLength={100}
              />
            </label>
            <label className="block text-sm">
              Opening line · {l}
              <textarea
                required
                name={n ? "intro_hi" : "intro"}
                className={field}
                maxLength={240}
              />
            </label>
          </div>
        ))}
      </div>
      {fields.map((f, i) => (
        <fieldset key={i} className="bg-card p-4 rounded-2xl space-y-3 min-w-0">
          <div className="flex justify-between gap-2 items-center flex-wrap">
            <strong>Question {i + 1}</strong>
            <select
              aria-label="Question type"
              className="p-2 text-sm bg-background border rounded-lg"
              value={f.kind}
              onChange={(e) => update(i, { kind: e.target.value as Draft["kind"] })}
            >
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <label className="text-sm">
              <input
                type="checkbox"
                checked={f.required}
                onChange={(e) => update(i, { required: e.target.checked })}
              />{" "}
              Required
            </label>
            <button
              type="button"
              className="text-sm underline"
              disabled={fields.length === 1}
              onClick={() => setFields((old) => old.filter((_, j) => j !== i))}
            >
              Remove
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            {["English", "हिन्दी"].map((l, n) => (
              <div key={l} className="space-y-2">
                <input
                  required
                  aria-label={"Question " + (i + 1) + " " + l}
                  placeholder={l}
                  className={field}
                  maxLength={150}
                  value={f.label[n]}
                  onChange={(e) =>
                    update(i, {
                      label: n ? [f.label[0], e.target.value] : [e.target.value, f.label[1]],
                    })
                  }
                />
                {["radio", "select"].includes(f.kind) && (
                  <label className="block text-xs">
                    Choices in matching order · {l}
                    <textarea
                      required
                      className={field}
                      rows={4}
                      placeholder="One choice per line"
                      value={f.options[n]}
                      onChange={(e) =>
                        update(i, {
                          options: n
                            ? [f.options[0], e.target.value]
                            : [e.target.value, f.options[1]],
                        })
                      }
                    />
                  </label>
                )}
              </div>
            ))}
          </div>
        </fieldset>
      ))}
      {error && (
        <p className="text-destructive" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className={btn}
          disabled={fields.length >= 20}
          onClick={() => setFields((old) => [...old, blank()])}
        >
          + Add question
        </button>
        <button className={primary} disabled={busy}>
          Create closed form
        </button>
      </div>
    </form>
  );
}
