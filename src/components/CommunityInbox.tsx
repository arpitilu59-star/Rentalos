import { GoogleReviewSettings } from "./GoogleReviewSettings";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { communityInbox, moderateReview } from "@/lib/community.functions";
import { stepsFor, roles } from "@/lib/community";
import { SurveyManager } from "./SurveyManager";
const date = (s: string) =>
  new Date(s).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

export function CommunityInbox() {
  const [formId, setFormId] = useState<string>();
  const [page, setPage] = useState(0);
  const read = useServerFn(communityInbox),
    moderate = useServerFn(moderateReview);
  const client = useQueryClient();
  const q = useQuery({
    queryKey: ["community-inbox", formId, page],
    queryFn: () => read({ data: { page, formId } }),
    gcTime: 0,
    refetchInterval: 60000,
    retry: false,
  });
  const action = useMutation({
    mutationFn: (data: { id: string; version: string; state: "published" | "hidden" }) =>
      moderate({ data }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["community-inbox"] }),
        client.invalidateQueries({ queryKey: ["public-reviews"] }),
      ]),
  });
  const data = q.data;
  return (
    <section className="space-y-4 border border-border p-4 rounded-2xl bg-card">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <h2 className="font-semibold">Rental survey & public reviews</h2>
        <button className="underline text-sm" onClick={() => void q.refetch()}>
          Refresh
        </button>
      </div>
      {q.isError ? (
        <p role="alert">Community data unavailable.</p>
      ) : !data ? (
        <p>Loading…</p>
      ) : (
        <>
          <GoogleReviewSettings />
          <SurveyManager
            key={[data.selected.id, data.selected.starts_at, data.selected.ends_at].join("-")}
            current={data.selected}
            forms={data.forms}
            choose={(id) => {
              setFormId(id);
              setPage(0);
            }}
          />
          <div className="flex flex-wrap gap-4 text-sm">
            <strong>{data.count} private responses</strong>
            <strong>{data.reviewCount} reviews</strong>
            <a className="underline" href="/review" target="_blank" rel="noreferrer">
              View review form
            </a>
          </div>
          <details open={data.answers.length > 0}>
            <summary className="text-sm font-semibold cursor-pointer">Private answers</summary>
            <div className="grid sm:grid-cols-2 gap-3 mt-3">
              {data.answers.map((a, i) => (
                <article
                  key={i}
                  className="min-w-0 rounded-xl bg-muted/50 p-4 text-sm space-y-1.5 [overflow-wrap:anywhere]"
                >
                  <div className="text-xs text-muted-foreground">
                    {date(a.created_at)} · {a.source}
                  </div>
                  <dl className="space-y-1.5">
                    {stepsFor(data.selected, a.answers.role)
                      .flat()
                      .map((q) => {
                        const value = a.answers[q.key];
                        return value ? (
                          <div key={q.key}>
                            <dt className="text-xs text-muted-foreground">{q.label[0]}</dt>
                            <dd className="font-medium">{q.options[value]?.[0] ?? value}</dd>
                          </div>
                        ) : null;
                      })}
                  </dl>
                </article>
              ))}
            </div>
          </details>
          <h3 className="font-medium text-sm">Review moderation</h3>
          <p className="text-xs text-muted-foreground">
            Keep positive and critical experiences. Hide spam, personal details and abuse. Only the
            reviewer’s name, rating and text appear publicly.
          </p>
          {action.isError && <p role="alert">Couldn’t update this version. Refresh first.</p>}
          {data.reviews.map((r) => (
            <div
              key={r.id}
              className="rounded-xl border border-border p-3 text-sm space-y-2 [overflow-wrap:anywhere]"
            >
              <strong>
                {r.display_name} · {roles[r.role][0]} · {r.stars}/5 · {r.state} ·{" "}
                {date(r.consented_at)}
              </strong>
              <p>{r.body}</p>
              {(["published", "hidden"] as const)
                .filter((state) => state !== r.state)
                .map((state) => (
                  <button
                    type="button"
                    key={state}
                    className="rounded-full py-1.5 px-3 border border-border mr-2"
                    disabled={action.isPending}
                    onClick={() => action.mutate({ id: r.id, version: r.consented_at, state })}
                  >
                    {state === "published" ? "Publish" : "Hide"}
                  </button>
                ))}
            </div>
          ))}
          {(page > 0 || Math.max(data.count, data.reviewCount) > 50) && (
            <div className="flex gap-4 text-sm">
              <button disabled={!page} onClick={() => setPage((n) => n - 1)}>
                Previous
              </button>
              Page {page + 1}
              <button
                disabled={(page + 1) * 50 >= Math.max(data.count, data.reviewCount)}
                onClick={() => setPage((n) => n + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
