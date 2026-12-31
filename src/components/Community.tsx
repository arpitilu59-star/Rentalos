import { ReviewDeck } from "./rental-life/Decks";
import { usePeriod } from "@/season27/web";
import { useState, useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Star } from "lucide-react";
import { publicReviews } from "@/lib/community.functions";
import { REVIEW_PREVIEW, surveyKey, type SurveyForm } from "@/lib/community";
import { useSurvey } from "./useSurvey";
import {ResponseForm as Form} from "./ResponseForm";

export function SurveyInvitation() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (location.hash) return;
    // Let visitors see the landing screen and use its search first.
    const invite = () => {
      if (window.scrollY < window.innerHeight * 0.6 || location.hash) return;
      window.removeEventListener("scroll", invite);
      setReady(true);
    };
    window.addEventListener("scroll", invite, { passive: true });
    return () => window.removeEventListener("scroll", invite);
  }, []);
  const survey = useSurvey();
  const form = survey.data?.form;
  if (!ready || !form?.popup) return null;
  return <Invitation key={form.id} form={form} />;
}
function Invitation({ form }: { form: SurveyForm }) {
  const [show, setShow] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    try {
      const v = localStorage.getItem(surveyKey(form.id));
      if (v === "complete" || Number(v) > Date.now()) return;
    } catch {}
    if (
      location.hash ||
      document.hidden ||
      document.querySelector('[aria-expanded="true"][aria-controls]') ||
      document.querySelector('[role="dialog"],dialog[open],video:fullscreen') ||
      document.activeElement?.matches("input,textarea,select,[contenteditable=true]")
    )
      return;
    setShow(true);
  }, [form.id]);
  useEffect(() => {
    const d = ref.current;
    if (!show || !d) return;
    d.showModal();
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
      d.close();
    };
  }, [show]);
  function dismiss() {
    setShow(false);
    try {
      const k = surveyKey(form.id);
      if (localStorage.getItem(k) !== "complete")
        localStorage.setItem(k, String(Date.now() + 7 * 86400000));
    } catch {}
  }
  if (!show) return null;
  return (
    <dialog
      className="m-auto w-[min(94vw,620px)] max-h-[90dvh] overscroll-contain rounded-3xl bg-background text-foreground shadow-2xl backdrop:bg-black/50"
      ref={ref}
      aria-label="RentalOS survey"
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
    >
        <Form initial={form} embedded dismiss={dismiss} />

    </dialog>
  );
}

export function Community({editorial=false}:{editorial?:boolean}={}) {
  const { regional } = usePeriod();
  const anchor = useRef<HTMLElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  function scroll(direction: number) {
    const el = rail.current;
    el?.scrollBy({
      left: direction * ((el.firstElementChild?.clientWidth ?? 300) + 18),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  const [near, setNear] = useState(false);
  const [all,expand] = useState(false);
  const reveal = useRef(false);
  const read = useServerFn(publicReviews);
  useEffect(() => {
    if(location.hash==="#reviews"){
      setNear(true);
      const el=anchor.current;
      const frame=requestAnimationFrame(()=>el?.scrollIntoView({block:"start"}));
      return ()=>cancelAnimationFrame(frame);
    }
    if (!anchor.current || !window.IntersectionObserver) {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "480px" },
    );
    io.observe(anchor.current);
    const fallback=window.setTimeout(()=>{setNear(true);io.disconnect()},2200);
    return () => {window.clearTimeout(fallback);io.disconnect()};
  }, []);
  const q = useQuery({
    queryKey: ["public-reviews", all],
    queryFn: () => read({data:{all}}),
    placeholderData: previous=>previous,
    enabled: near,
    retry: 1,
    staleTime: 15000,
    refetchOnWindowFocus: "always",
    refetchInterval: 30000,
  });
  const rows = q.data?.rows ?? [];
  useEffect(()=>{
    if(!reveal.current || q.isPlaceholderData || rows.length<=REVIEW_PREVIEW)return;
    reveal.current=false;
    const first=rail.current?.children[REVIEW_PREVIEW] as HTMLElement|undefined;
    first?.focus({preventScroll:true});
    first?.scrollIntoView({inline:"start",block:"nearest",behavior:"instant"});
  },[q.isPlaceholderData,rows.length]);
  const survey = useSurvey(undefined, near);
  const count = survey.data?.count;
  const form = survey.data?.form;
  const deck=regional && !all && !q.isError && !!rows.length;
  if(editorial)return (
    <section id="reviews" ref={anchor} className="wrap block reviews reveal">
      <div className="heading"><h2>RentalOS <em>reviews.</em></h2>
        <div className="controls">
          {rows.length>1 && !all && !deck && <>
            <button className="outline" aria-label="Previous reviews" onClick={()=>scroll(-1)}>←</button>
            <button className="outline" aria-label="Next reviews" onClick={()=>scroll(1)}>→</button>
          </>}
          {rows.length>3 && <button className="text" disabled={q.isPlaceholderData} aria-expanded={all} aria-controls="review-rail" onClick={()=>expand(!all)}>{all?"Show fewer reviews":"Read all reviews"}</button>}
          {q.data?.googleUrl && <a className="text" href={q.data.googleUrl} target="_blank" rel="noreferrer">Review on Google</a>}
        </div>
      </div>
      {deck ? <ReviewDeck rows={rows}/> : <div ref={rail} id="review-rail" role="region" aria-label="All RentalOS reviews" tabIndex={0} className={"trio"+(all?" expanded":"")}>
        {q.isError ? <button className="text" onClick={()=>void q.refetch()}>Retry reviews</button>:q.isPending?<p>Loading reviews…</p>:!rows.length?<p>Share your experience with RentalOS.</p>:rows.map((r,i)=><figure key={i}>
          <span aria-label={r.stars+" out of 5 stars"}>{"★".repeat(r.stars)}</span>
          <blockquote>“{r.body}”</blockquote>
          <figcaption>{r.display_name} · <time dateTime={r.consented_at}>{new Date(r.consented_at).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric"})}</time></figcaption>
        </figure>)}
      </div>}
      <div className="feedback">
        <p>{form?"What would make you trust a rental?":"How was your experience?"} {typeof count==="number"&&form&&<small> · {count} {count===1?"survey response":"survey responses"}</small>}</p>
        {form&&<><a className="text" href="/survey?source=landing">Take the survey</a><a className="text" href="/survey?lang=hi&source=landing" lang="hi">हिन्दी</a></>}
        <a className="text" href="/review">Write a review</a>
      </div>
    </section>);
  return (
    <section
      ref={anchor}
      id="reviews"
      className="max-w-6xl mx-auto px-4 py-12 scroll-mt-20"
      aria-labelledby="reviews-title"
    >
      <div className="flex flex-wrap justify-between items-end gap-5">
        <div>
          <h2 id="reviews-title" className="text-2xl md:text-3xl font-semibold tracking-tight">
            RentalOS reviews
          </h2>
          <p className="text-sm mt-2 max-w-xl text-muted-foreground">
            {q.data?.reviewCount
              ? q.data.reviewCount + " " + (q.data.reviewCount === 1 ? "review" : "reviews") + " · "
              : ""}
            People share their own experiences. Tell us what worked and what could be better.
          </p>
        </div>
        {q.data?.googleUrl && <a href={q.data.googleUrl} target="_blank" rel="noreferrer"
          className="inline-flex items-center gap-2 rounded-full border px-5 py-3 font-semibold text-primary">
          Review on Google <ArrowUpRight className="size-4" />
        </a>}
        <a
          className="inline-flex gap-2 items-center rounded-full py-3 px-5 font-semibold text-primary-foreground bg-primary"
          href="/review"
        >
          Write a review <ArrowUpRight className="size-4" />
        </a>
      </div>
      {rows.length > 1 && (
        <div className="flex items-center flex-wrap gap-2 mt-4">
          <button
            type="button"
            className="size-11 rounded-full border bg-card hover:bg-accent"
            onClick={() => scroll(-1)}
            aria-label="Previous reviews"
          >
            ←
          </button>
          <button
            type="button"
            className="size-11 rounded-full border bg-card hover:bg-accent"
            onClick={() => scroll(1)}
            aria-label="Next reviews"
          >
            →
          </button>
          <span className="text-xs text-muted-foreground">
            Swipe or use the arrows · {rows.length} of {q.data?.reviewCount} reviews
          </span>
          {(q.data?.reviewCount??0)>REVIEW_PREVIEW && (
            <button type="button" className="min-h-11 px-4 rounded-full border border-primary text-primary font-semibold text-sm hover:bg-accent sm:ml-auto"
              aria-expanded={all} aria-controls="review-rail" disabled={q.isPlaceholderData}
              onClick={()=>{
                reveal.current=!all;
                if(all)rail.current?.scrollTo({left:0});
                expand(!all);
              }}>
              {all?(q.isPlaceholderData?"Loading reviews…":"Show first 15"):"See all reviews"}
            </button>
          )}
        </div>
      )}
      <div
        ref={rail}
        id="review-rail"
        tabIndex={0}
        role="region"
        aria-label="All RentalOS reviews"
        className="mt-4 flex gap-4 overflow-x-auto pb-4 snap-x snap-mandatory overscroll-x-contain"
      >
        {!near || q.isPending ? (
          <p role="status" className="text-sm text-muted-foreground">
            Loading reviews…
          </p>
        ) : q.isError ? (
          <button className="text-primary underline" onClick={() => void q.refetch()}>
            Retry reviews
          </button>
        ) : rows.length ? (
          rows.map((row, i) => (
            <figure tabIndex={-1}
              key={i}
              className="flex shrink-0 w-[86%] sm:w-[47%] lg:w-[32%] snap-start flex-col rounded-3xl border border-border bg-card p-5 gap-4 min-w-0"
            >
              <div className="flex gap-1 items-center" aria-label={row.stars + " out of 5 stars"}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    className={
                      "size-4 " +
                      (row.stars >= n ? "text-amber-700 fill-amber-400" : "text-muted-foreground")
                    }
                    key={n}
                  />
                ))}
                <span className="ml-1 text-xs">{row.stars}/5</span>
              </div>
              <blockquote className="text-base leading-7 [overflow-wrap:anywhere] whitespace-pre-wrap">
                {row.body}
              </blockquote>
              <figcaption className="text-sm mt-auto text-primary font-semibold [overflow-wrap:anywhere]">
                {row.display_name}
                <time
                  dateTime={row.consented_at}
                  className="block mt-1 text-xs text-muted-foreground font-normal"
                >
                  {new Date(row.consented_at).toLocaleDateString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </time>
              </figcaption>
            </figure>
          ))
        ) : (
          <div className="md:col-span-3 rounded-3xl bg-card border border-border p-5 text-sm">
            No published reviews here yet. If you’ve tried RentalOS, tell others what worked and
            what didn’t.
          </div>
        )}
      </div>
      {survey.isError ? (
        <button className="underline mt-4" onClick={() => void survey.refetch()}>
          Retry survey
        </button>
      ) : (
        count != null && (
          <div className="mt-5 bg-[#103c30] text-[#fff8e8] rounded-[26px] flex gap-5 flex-wrap items-center justify-between p-6 md:p-8">
            <div className="max-w-lg [overflow-wrap:anywhere]">
              <p
                className="text-[#d9edb3] font-semibold flex items-baseline gap-2"
                aria-live="polite"
              >
                <span className="text-3xl tabular-nums">{count.toLocaleString("en-IN")}</span>
                {count === 1 ? "survey response" : "survey responses"}
              </p>
              {form && (
                <>
                  <h3 className="text-xl mt-2 font-semibold">{form.title}</h3>
                  <p className="mt-1 text-sm text-[#dce7d7]">
                    Your answers stay private. No account needed.
                  </p>
                </>
              )}
            </div>
            {form && (
              <div className="flex gap-3 items-center flex-wrap">
                <a
                  href="/survey?source=landing"
                  className="bg-[#d9edb3] text-[#113f31] rounded-full px-5 py-3 font-semibold text-sm"
                >
                  Take the survey
                </a>
                <a href="/survey?lang=hi&source=landing" className="underline">
                  हिन्दी
                </a>
              </div>
            )}
          </div>
        )
      )}
    </section>
  );
}
