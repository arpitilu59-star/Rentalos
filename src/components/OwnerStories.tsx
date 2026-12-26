import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { publicStories, manageStory, type OwnerStory } from "@/lib/owner-stories.functions";
import { supabase } from "@/integrations/supabase/client";

function Clip({ story }: { story: OwnerStory }) {
  return (
    <figure>
      <video
        controls
        playsInline
        preload="metadata"
        src={story.url}
        aria-label={story.name}
        className="w-full max-h-80 bg-black rounded-2xl"
      />
      <figcaption>{story.name}</figcaption>
    </figure>
  );
}
export function OwnerStories({ hi }: { hi: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [enabled, setEnabled] = useState(false);
  const manage = useServerFn(manageStory);
  const list = useServerFn(publicStories);
  const stories = useQuery({
    queryKey: ["owner-stories"],
    queryFn: () => list(),
    staleTime: 240000,
    refetchInterval: 480000,
    retry: false,
  });
  const mine = useQuery({
    queryKey: ["my-owner-story"],
    enabled: open,
    queryFn: async () => {
      if (!(await supabase.auth.getSession()).data.session) return "signin";
      return (await manage({ data: { action: "mine" } })).status;
    },
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const tr = (en: string, h: string) => (hi ? h : en);
  const refresh = () => Promise.all([mine.refetch(), stories.refetch()]);
  return (
    <section className="pg-stories" id="stories">
      {stories.data?.length ? (
        <>
          <h2>{tr("Meet the owners", "पीजी मालिकों के अनुभव")}</h2>
          <div className="pg-clips">
            {stories.data.map((s) => (
              <Clip story={s} key={s.id} />
            ))}
          </div>
        </>
      ) : null}
      <button className="pg-secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
        {tr("Share your PG experience on video", "वीडियो में अपना पीजी अनुभव साझा करें")}{" "}
        {open ? "−" : "+"}
      </button>
      {open && (
        <div className="pg-upload">
          {mine.isLoading ? (
            tr("Checking your account…", "खाता जाँच रहे हैं…")
          ) : mine.isError ? (
            tr("Please sign in again.", "दोबारा प्रवेश करें।")
          ) : mine.data === "signin" ? (
            <a href="/landlord/login">
              {tr(
                "Sign in as a PG owner to submit or withdraw a video →",
                "वीडियो भेजने या वापस लेने के लिए पीजी मालिक के रूप में प्रवेश करें →",
              )}
            </a>
          ) : mine.data === "no-pg" ? (
            <a href="/properties">{tr("Register your PG first →", "पहले अपना पीजी जोड़ें →")}</a>
          ) : mine.data === "pending" || mine.data === "published" ? (
            <>
              <p>
                {mine.data === "pending"
                  ? tr("Your video is awaiting review.", "आपका वीडियो समीक्षा के लिए भेजा गया है।")
                  : tr("Your video is public.", "आपका वीडियो प्रकाशित हो गया है।")}
              </p>
              <button
                className="pg-secondary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await manage({ data: { action: "withdraw" } });
                    await refresh();
                    setNotice(
                      tr(
                        "Consent withdrawn. Existing playback links expire within 10 minutes.",
                        "सहमति वापस ली गई। पुराने लिंक दस मिनट में बंद हो जाएँगे।",
                      ),
                    );
                  } catch {
                    setNotice(tr("Please try again.", "फिर प्रयास करें।"));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {tr("Withdraw consent and remove video", "सहमति वापस लें और वीडियो हटाएँ")}
              </button>
            </>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!enabled || busy) return;
                const data = new FormData(e.currentTarget),
                  file = data.get("clip");
                if (
                  !(file instanceof File) ||
                  file.size > 31457280 ||
                  !file.size ||
                  !["video/mp4", "video/webm"].includes(file.type)
                ) {
                  setNotice(
                    tr(
                      "Select an MP4 or WebM up to 30 MB.",
                      "30 एमबी तक की MP4 या WebM फ़ाइल चुनें।",
                    ),
                  );
                  return;
                }
                setBusy(true);
                setNotice("");
                try {
                  const signed = await manage({
                    data: {
                      action: "upload",
                      extension: file.type === "video/mp4" ? "mp4" : "webm",
                    },
                  });
                  if (!signed.clip || !signed.token) throw Error();
                  const up = await supabase.storage
                    .from("pg-owner-stories")
                    .uploadToSignedUrl(signed.clip, signed.token, file, { contentType: file.type });
                  if (up.error) throw up.error;
                  await manage({
                    data: {
                      action: "submit",
                      clip: signed.clip,
                      consent: true,
                      displayName: String(data.get("name")).trim(),
                    },
                  });
                  setEnabled(false);
                  await refresh();
                } catch {
                  setNotice(
                    tr(
                      "Submission failed. Check your video or try later.",
                      "वीडियो भेजा नहीं गया। फ़ाइल जाँचें या बाद में प्रयास करें।",
                    ),
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                {tr("Public display name", "सार्वजनिक नाम")}
                <input name="name" minLength={2} maxLength={50} required />
              </label>
              <label>
                {tr(
                  "Your own video, up to 30 MB. Keep tenants and personal information out of frame.",
                  "अपना वीडियो भेजें, अधिकतम 30 एमबी। किरायेदार या निजी जानकारी दिखाई नहीं देनी चाहिए।",
                )}
                <input name="clip" type="file" accept="video/mp4,video/webm" required />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  required
                />{" "}
                {tr(
                  "I am an adult PG owner. This is my recording and my honest experience. I give RentalOS permission to publish my video and name on this website after review. I can withdraw permission here at any time.",
                  "मैं वयस्क पीजी मालिक हूँ। यह मेरी अपनी रिकॉर्डिंग और सच्चा अनुभव है। मैं समीक्षा के बाद इस वेबसाइट पर अपना नाम और वीडियो प्रकाशित करने की अनुमति देता हूँ। मैं यहाँ कभी भी सहमति वापस ले सकता हूँ।",
                )}
              </label>
              <button className="pg-primary" disabled={busy || !enabled}>
                {busy
                  ? tr("Uploading…", "भेज रहे हैं…")
                  : tr("Submit for review", "समीक्षा के लिए भेजें")}
              </button>
            </form>
          )}
          <p role="status">{notice}</p>
        </div>
      )}
    </section>
  );
}
export function OwnerReview() {
  const manage = useServerFn(manageStory);
  const [error, setError] = useState("");
  const q = useQuery({
    queryKey: ["review-owner-videos"],
    queryFn: async () => (await manage({ data: { action: "review" } })).rows,
    retry: false,
    refetchInterval: 480000,
  });
  if (!q.data) return null;
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">PG owner video testimonials</h2>
      <p className="text-sm">
        Check the owner’s identity, their permission and the video for private details before
        publishing. {q.data.length} submitted or published.
      </p>
      <div className="grid gap-6 md:grid-cols-3">
        {q.data.map((s) => (
          <div key={s.id}>
            <Clip story={s} />
            <p>
              {s.status} · Consent recorded {new Date(s.when).toLocaleDateString("en-IN")}
            </p>
            {(["published", "declined"] as const).map((decision) =>
              decision === s.status ? null : (
                <button
                  className="rounded-xl border px-4 py-2"
                  key={decision}
                  onClick={async () => {
                    if (
                      !confirm(
                        decision === "published"
                          ? "Publish this owner’s name and video on the RentalOS website?"
                          : "Remove this video from publication and the review queue?",
                      )
                    )
                      return;
                    try {
                      await manage({ data: { action: "decision", id: s.id, decision } });
                      await q.refetch();
                      setError("");
                    } catch {
                      setError("Refresh and check whether permission is still active.");
                    }
                  }}
                >
                  {decision === "published" ? "Approve and publish" : "Decline or unpublish"}
                </button>
              ),
            )}
          </div>
        ))}
      </div>
      <p role="status">{error}</p>
    </section>
  );
}
