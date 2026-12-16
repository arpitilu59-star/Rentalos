import { ArrowRight, ArrowLeft, X, Check, Copy, MessageCircle, ShieldCheck } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  stepsFor,
  sources,
  surveyKey,
  formUrl,
  type Question,
  type SurveyForm,
} from "@/lib/community";
import { validAnswer } from "@/lib/community-validation";
import { ProductReviewForm } from "./ProductReviewForm";
import { useSurvey } from "./useSurvey";

const field =
  "w-full min-w-0 max-w-full rounded-xl px-3 py-3 bg-background border border-input text-base focus-visible:outline-2 focus-visible:outline-primary";
function QuestionField({
  q,
  value,
  change,
  hi,
}: {
  q: Question;
  value: string;
  change: (value: string) => void;
  hi: boolean;
}) {
  const i = hi ? 1 : 0;
  const label = q.label[i] + (q.required ? "" : hi ? " (वैकल्पिक)" : " (optional)");
  const attrs = {
    name: q.key,
    required: q.required,
    className: field,
    value,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      change(e.target.value),
  };
  if (q.kind === "radio")
    return (
      <fieldset className="space-y-3 min-w-0">
        <legend className="font-semibold text-lg">{label}</legend>
        <div className="grid sm:grid-cols-2 gap-2">
          {Object.entries(q.options).map(([k, pair]) => (
            <label
              key={k}
              className={
                "rounded-2xl p-4 cursor-pointer border flex gap-3 items-center font-medium leading-snug " +
                (value === k
                  ? "bg-accent text-primary border-primary"
                  : "border-border hover:bg-muted")
              }
            >
              <input
                type="radio"
                className="size-4 shrink-0 accent-primary"
                required={q.required}
                name={q.key}
                value={k}
                checked={value === k}
                onChange={() => change(k)}
              />
              {pair[i]}
            </label>
          ))}
          {!q.required && value && (
            <button type="button" className="text-sm underline" onClick={() => change("")}>
              {hi ? "चयन हटाएँ" : "Clear selection"}
            </button>
          )}
        </div>
      </fieldset>
    );
  return (
    <label className="block min-w-0 space-y-2">
      <span className="font-medium">{label}</span>
      {q.kind === "select" ? (
        <select {...attrs}>
          <option value="">{hi ? "विकल्प चुनें" : "Choose an option"}</option>
          {Object.entries(q.options).map(([k, p]) => (
            <option key={k} value={k}>
              {p[i]}
            </option>
          ))}
        </select>
      ) : q.kind === "paragraph" ? (
        <textarea {...attrs} rows={3} maxLength={400} />
      ) : (
        <input
          {...attrs}
          type={q.kind === "phone" ? "tel" : q.kind}
          autoComplete={q.kind === "phone" ? "tel" : q.key === "name" ? "given-name" : "off"}
          inputMode={q.kind === "number" ? "decimal" : undefined}
          step={q.kind === "number" ? "any" : undefined}
          maxLength={q.kind === "email" ? 150 : 100}
        />
      )}
    </label>
  );
}

export function ResponseForm({
  mode = "survey",
  embedded = false,
  dismiss,
  initial,
}: {
  mode?: "survey" | "review";
  embedded?: boolean;
  dismiss?: () => void;
  initial?: SurveyForm;
}) {
  const [hi, setHi] = useState(false),
    [ready, setReady] = useState(false),
    [id, setId] = useState<string | undefined>();
  const t = (en: string, hindi: string) => (hi ? hindi : en);
  const review = mode === "review";
  const [copy, setCopy] = useState("");
  const [source, setSource] = useState("direct");
  const query = useSurvey(id, ready && !review && !initial);
  const form = initial ?? query.data?.form;
  const link = review
    ? "https://www.rentalos.in/review"
    : form
      ? formUrl(form.id)
      : "https://www.rentalos.in/survey";
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    const src = p.get("source") || "direct";
    setSource(embedded ? "landing" : sources.some((x) => x === src) ? src : "direct");
    setId(p.get("form") || undefined);
    setHi(p.get("lang") === "hi");
    setReady(true);
  }, [embedded]);
  const Wrapper = embedded ? "div" : "main";
  const Header = embedded ? "h2" : "h1";
  const title = review
    ? t("Review RentalOS", "RentalOS पर राय दें")
    : form
      ? t(form.title, form.title_hi)
      : t("Rental survey", "किराया सर्वेक्षण");
  const intro = review
    ? t(
        "Tried RentalOS? Tell others what helped and what needs to change.",
        "क्या आपने RentalOS इस्तेमाल किया है? बताइए, क्या अच्छा लगा और क्या सुधारना चाहिए।",
      )
    : form
      ? t(form.intro, form.intro_hi)
      : "";
  return (
    <Wrapper
      lang={hi ? "hi" : "en"}
      className={
        "bg-background px-4 pb-6 text-foreground [overflow-wrap:anywhere] " +
        (embedded ? "" : "min-h-screen")
      }
    >
      <div className="max-w-2xl mx-auto">
        <header className="flex justify-between items-center py-3 gap-2 sticky top-0 z-10 bg-background">
          {embedded ? (
            <button className="flex gap-1 items-center px-2 py-2" onClick={dismiss}>
              <X className="size-4" />
              {t("Close", "बंद करें")}
            </button>
          ) : (
            <a href="/" className="font-bold flex gap-2 items-center">
              <ArrowLeft className="size-4" />
              RentalOS
            </a>
          )}
          <div className="inline-flex rounded-full border border-border bg-card p-1">
            {["English", "हिन्दी"].map((name, n) => (
              <button
                key={name}
                disabled={!ready}
                lang={n ? "hi" : "en"}
                aria-pressed={hi === Boolean(n)}
                onClick={() => setHi(!!n)}
                className={
                  "rounded-full py-2 px-3 text-sm " +
                  (hi === Boolean(n) ? "bg-[#103c30] text-white" : "")
                }
              >
                {name}
              </button>
            ))}
          </div>
        </header>
        <div className="relative overflow-hidden rounded-3xl bg-[#103c30] text-[#fff8e8] p-5 sm:p-7">
          <div
            aria-hidden
            className="absolute -right-16 -bottom-24 rounded-full size-64 border-[26px] border-[#c5d79d]/10"
          />
          <div className="relative">
            <p className="font-semibold text-sm text-[#daecaa] flex items-center gap-2">
              <ShieldCheck className="size-5" />
              {review
                ? t("Public review", "सार्वजनिक राय")
                : t("Private answers · No sign-in", "निजी उत्तर · बिना लॉगिन")}
            </p>
            <Header className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-balance">
              {title}
            </Header>
            {intro && <p className="mt-3 leading-6 text-sm">{intro}</p>}
          </div>
        </div>
        <div className="mt-4 p-4 sm:p-6 rounded-3xl border border-border bg-card shadow-sm">
          {review && ready ? (
            <ProductReviewForm hi={hi} />
          ) : form ? (
            <SurveySteps key={form.id} form={form} hi={hi} source={source} dismiss={dismiss} />
          ) : !ready || query.isPending ? (
            <p role="status">{t("Loading…", "कृपया प्रतीक्षा करें…")}</p>
          ) : query.isError ? (
            <button onClick={() => void query.refetch()}>
              {t("Try again", "दोबारा कोशिश करें")}
            </button>
          ) : (
            <p>
              {t(
                "This form is not accepting responses right now.",
                "अभी इस फ़ॉर्म में उत्तर स्वीकार नहीं किए जा रहे हैं।",
              )}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 mt-4 text-sm font-semibold text-primary">
          {ready && (review || form) && (
            <>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 py-2"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    setCopy("ok");
                  } catch {
                    setCopy("manual");
                  }
                }}
              >
                <Copy className="size-4" />
                {copy === "ok"
                  ? t("Link copied", "लिंक कॉपी हुआ")
                  : review
                    ? t("Copy review link", "राय का लिंक कॉपी करें")
                    : t("Copy survey link", "सर्वेक्षण का लिंक कॉपी करें")}
              </button>
              <a
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex gap-2 py-2 items-center"
                href={
                  "https://wa.me/?text=" +
                  encodeURIComponent(
                    (review
                      ? t(
                          "How was your experience with RentalOS?",
                          "RentalOS के साथ आपका अनुभव कैसा रहा?",
                        )
                      : title) +
                      " " +
                      link +
                      (link.includes("?") ? "&" : "?") +
                      "source=whatsapp" +
                      (hi ? "&lang=hi" : ""),
                  )
                }
              >
                <MessageCircle className="size-4" />
                {t("WhatsApp", "वॉट्सऐप")}
              </a>
              {copy === "manual" && (
                <input
                  readOnly
                  aria-label={t("Share link", "साझा करने का लिंक")}
                  className={field}
                  onFocus={(e) => e.currentTarget.select()}
                  value={link}
                />
              )}
            </>
          )}
          <a
            className="underline font-normal"
            href={(review ? "/survey" : "/review") + (hi ? "?lang=hi" : "")}
          >
            {review
              ? t("Private survey", "निजी सर्वेक्षण")
              : t("Write a public review", "सार्वजनिक राय दें")}
          </a>
        </div>
      </div>
    </Wrapper>
  );
}

function SurveySteps({
  form,
  hi,
  source,
  dismiss,
}: {
  form: SurveyForm;
  hi: boolean;
  source: string;
  dismiss?: () => void;
}) {
  const t = (en: string, hindi: string) => (hi ? hindi : en);
  const [step, setStep] = useState(0),
    [answers, setAnswers] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false),
    [website, setWebsite] = useState(""),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false);
  const [issue, setIssue] = useState<string[]>([]);
  const area = useRef<HTMLDivElement>(null);
  const uuid = useRef("");
  const client = useQueryClient();
  const k = surveyKey(form.id);
  const steps = stepsFor(form, answers.role);
  const last = step === steps.length - 1;
  useEffect(() => {
    try {
      if (localStorage.getItem(k) === "complete") setDone(true);
    } catch {}
  }, [k]);
  function go(n: number) {
    setIssue([]);
    setStep(n);
    const d = area.current?.closest("dialog");
    if (d) d.scrollTop = 0;
    else window.scrollTo(0, 0);
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const bad = steps[step].find(
      (q) => !validAnswer(q, (answers[q.key] || "").trim(), form.preset),
    );
    if (bad) {
      setIssue(
        bad.kind === "phone"
          ? [
              "Enter a valid 10-digit Indian mobile number.",
              "भारत का सही 10 अंकों का मोबाइल नंबर लिखें।",
            ]
          : [
              "Check your answer for “" + bad.label[0] + "”.",
              "“" + bad.label[1] + "” का उत्तर जाँचें।",
            ],
      );
      return;
    }
    if (form.preset && Number(answers.available) > Number(answers.units)) {
      setIssue([
        "Vacant units cannot exceed total units.",
        "खाली इकाइयाँ कुल इकाइयों से अधिक नहीं हो सकतीं।",
      ]);
      return;
    }
    if (!last) {
      go(step + 1);
      return;
    }
    if (!consent) {
      setIssue(["Please agree before submitting.", "भेजने से पहले सहमति दें।"]);
      return;
    }
    setBusy(true);
    setIssue([]);
    try {
      if (!uuid.current) {
        uuid.current = crypto.randomUUID();
        try {
          uuid.current = localStorage.getItem(k + "-id") || uuid.current;
          localStorage.setItem(k + "-id", uuid.current);
        } catch {}
      }
      const res = await fetch("/api/survey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          form_id: form.id,
          id: uuid.current,
          consent,
          answers,
          source,
          website,
        }),
        signal: AbortSignal.timeout(16000),
      });
      if (res.status === 429) {
        setIssue(["Try again in ten minutes.", "दस मिनट बाद फिर कोशिश करें।"]);
        return;
      }
      if (res.status === 410) {
        setIssue(["The form has closed.", "फ़ॉर्म बंद हो गया है।"]);
        return;
      }
      if (res.status === 400) {
        setIssue(["Check the fields before sending.", "भेजने से पहले उत्तर जाँचें।"]);
        return;
      }
      if (!res.ok || (await res.json()).ok !== true) throw new Error();
      try {
        localStorage.setItem(k, "complete");
      } catch {}
      setDone(true);
      setAnswers({});
      go(0);
      void client.invalidateQueries({ queryKey: ["survey"] });
    } catch {
      setIssue([
        "Couldn’t confirm delivery. Please retry.",
        "उत्तर मिलने की पुष्टि नहीं हुई। कृपया फिर कोशिश करें।",
      ]);
    } finally {
      setBusy(false);
    }
  }
  if (done)
    return (
      <div className="space-y-4">
        <p role="status" className="flex items-center gap-2">
          <Check className="size-5 shrink-0" />
          {t("Thank you. Your response has been recorded.", "धन्यवाद। आपका उत्तर दर्ज हो गया है।")}
        </p>
        {dismiss ? (
          <button className="underline" onClick={dismiss}>
            {t("Close", "बंद करें")}
          </button>
        ) : (
          <a className="inline-block underline" href="/#reviews">
            {t("View community feedback", "लोगों की राय देखें")}
          </a>
        )}
      </div>
    );
  return (
    <div ref={area}>
      <form noValidate onSubmit={submit} className="space-y-5">
        <div className="flex items-center gap-4">
          <span className="text-xs font-semibold text-muted-foreground">
            {t("Step", "चरण")} {step + 1} / {steps.length}
          </span>
          <div className="h-1.5 rounded-full flex-1 bg-muted overflow-hidden">
            <div
              className="bg-primary h-full"
              style={{ width: ((step + 1) * 100) / steps.length + "%" }}
            />
          </div>
        </div>
        <input
          hidden
          tabIndex={-1}
          autoComplete="off"
          name="website"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
        {steps[step].map((q) => (
          <QuestionField
            q={q}
            key={q.key}
            hi={hi}
            value={answers[q.key] ?? ""}
            change={(v) => {
              setIssue([]);
              setAnswers((old) => {
                const a = { ...old, [q.key]: v };
                if (q.key === "role") {
                  delete a.rent;
                  delete a.units;
                  delete a.available;
                  delete a.friction;
                  delete a.building_name;
                  delete a.building_description;
                  delete a.landlord_mobile;
                }
                return a;
              });
            }}
          />
        ))}
        {last && (
          <label className="flex items-start gap-3 text-sm leading-6">
            <input
              type="checkbox"
              className="size-5 shrink-0 mt-0.5 accent-primary"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              required
            />
            {t(
              "I agree to share these answers and any contact details privately with RentalOS for this survey. Only the response count is public.",
              "मैं अपने उत्तर और संपर्क विवरण इस सर्वेक्षण के लिए निजी तौर पर RentalOS के साथ साझा करने को सहमत हूँ। केवल उत्तरों की संख्या सार्वजनिक होगी।",
            )}
          </label>
        )}
        {issue.length > 0 && (
          <p className="text-sm text-destructive" role="alert">
            {issue[hi ? 1 : 0]}
          </p>
        )}
        <div className="flex items-center gap-3">
          {step > 0 && (
            <button type="button" disabled={busy} onClick={() => go(step - 1)}>
              {t("Back", "पीछे")}
            </button>
          )}
          <button
            type="submit"
            disabled={busy}
            className="rounded-full bg-primary text-primary-foreground font-semibold px-5 py-3 ml-auto inline-flex items-center gap-2 disabled:opacity-60"
          >
            {busy
              ? t("Sending…", "भेज रहे हैं…")
              : last
                ? t("Send answers", "उत्तर भेजें")
                : t("Continue", "आगे बढ़ें")}
            <ArrowRight className="size-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
