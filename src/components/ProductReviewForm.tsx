import { useState, useEffect } from "react";
import { Star } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { roles, type ReviewRole } from "@/lib/community";
import { reviewSchema } from "@/lib/community-validation";

const field = "w-full mt-2 px-3.5 py-3 text-base bg-background border border-input rounded-xl";
const keyName = "rentalos-review-key-v1";
const posted = (role: string) => "rentalos-review-posted-" + role;
export function ProductReviewForm({ hi }: { hi: boolean }) {
  const t = (en: string, hindi: string) => (hi ? hindi : en);
  const client = useQueryClient();
  const [role, setRole] = useState<ReviewRole | "">("");
  const [name, setName] = useState("");
  const [stars, setStars] = useState(0);
  const [body, setBody] = useState("");
  const [website, setWebsite] = useState("");
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  useEffect(() => setIssue(""), [hi]);
  const [saved, setSaved] = useState<ReviewRole[]>([]);
  useEffect(() => {
    try {
      if (localStorage.getItem(keyName))
        setSaved(
          (["tenant", "landlord"] as const).filter(
            (r) => localStorage.getItem(posted(r)) === "yes",
          ),
        );
    } catch {}
  }, []);
  async function send(remove?: ReviewRole) {
    if (busy) return;
    setIssue("");
    const review = reviewSchema.safeParse({ role, display_name: name, stars, body, consent });
    if (!remove && !review.success) {
      const problem = review.error.issues[0]?.path[0];
      setIssue(
        problem === "role"
          ? t("Select tenant or landlord.", "किरायेदार या मकान मालिक चुनें।")
          : problem === "consent"
            ? t(
                "Agree to publish your review before sending.",
                "भेजने से पहले राय प्रकाशित करने की सहमति दें।",
              )
            : problem === "display_name"
              ? t(
                  "Enter your own name using letters. No links or anonymous names.",
                  "अपना नाम अक्षरों में लिखें। लिंक या गुमनाम नाम न दें।",
                )
              : problem === "stars"
                ? t("Choose a star rating.", "स्टार रेटिंग चुनें।")
                : t(
                    "Write 15–400 characters without phone numbers, emails or links.",
                    "15–400 अक्षर लिखें। फ़ोन, ईमेल या लिंक न दें।",
                  ),
      );
      return;
    }
    let key: string;
    try {
      const existing = localStorage.getItem(keyName);
      if (remove && !existing) throw new Error();
      key = existing || crypto.randomUUID();
      if (!existing) localStorage.setItem(keyName, key);
    } catch {
      setIssue(
        t(
          "Allow browser storage to manage your review, or contact support@rentalos.in.",
          "अपनी राय बदलने या हटाने के लिए ब्राउज़र स्टोरेज चालू करें या support@rentalos.in से संपर्क करें।",
        ),
      );
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          remove
            ? { action: "remove", key, role: remove }
            : { action: "submit", key, review: review.data, website },
        ),
        signal: AbortSignal.timeout(12000),
      });
      if (response.status === 429) {
        setIssue(t("Please try again in ten minutes.", "दस मिनट बाद फिर कोशिश करें।"));
        return;
      }
      if (!response.ok) throw new Error();
      const { state } = await response.json();
      if (!["published", "pending", "removed"].includes(state)) throw new Error();
      if (remove) {
        setSaved((prev) => prev.filter((r) => r !== remove));
        try {
          localStorage.removeItem(posted(remove));
        } catch {}
      } else if (role) {
        setSaved((prev) => (prev.includes(role) ? prev : [...prev, role]));
        try {
          localStorage.setItem(posted(role), "yes");
        } catch {}
      }
      setStatus(state);
      setConsent(false);
      void client.invalidateQueries({ queryKey: ["public-reviews"] });
    } catch {
      setIssue(
        t(
          "Couldn’t confirm the change. Try again from this browser.",
          "पुष्टि नहीं हुई। इसी ब्राउज़र से फिर कोशिश करें।",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5">
      {status ? (
        <div className="space-y-4">
          <p role="status" className="text-lg font-semibold">
            {status === "removed"
              ? t("Your review was removed.", "आपकी राय हटा दी गई।")
              : status === "published"
                ? t("Thank you. Your review is now public.", "धन्यवाद। आपकी राय प्रकाशित हो गई है।")
                : t(
                    "Thank you. Your update is awaiting moderation.",
                    "धन्यवाद। आपकी राय जाँच के बाद दिखाई जाएगी।",
                  )}
          </p>
          <a href="/#reviews" className="block text-primary font-semibold underline">
            {t("See RentalOS reviews", "RentalOS की राय देखें")}
          </a>
          <button type="button" onClick={() => setStatus("")} className="text-sm underline">
            {t("Back to the form", "फ़ॉर्म पर वापस जाएँ")}
          </button>
        </div>
      ) : (
        <form
          noValidate
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <input
            hidden
            autoComplete="off"
            tabIndex={-1}
            name="website"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
          <label className="block">
            <strong>{t("Your public name", "आपका नाम जो सार्वजनिक दिखेगा")}</strong>
            <input
              className={field}
              required
              minLength={2}
              maxLength={60}
              autoComplete="given-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <fieldset>
            <legend className="font-semibold mb-2">
              {t("I used RentalOS as a", "मैंने RentalOS का इस्तेमाल किया")}
            </legend>
            <div className="flex flex-wrap gap-2">
              {(["tenant", "landlord"] as const).map((r) => (
                <label
                  key={r}
                  className={
                    "flex-1 border rounded-xl p-3 flex items-center gap-2 cursor-pointer " +
                    (role === r ? "border-primary bg-accent" : "border-border")
                  }
                >
                  <input
                    name="role"
                    className="size-4 accent-primary"
                    type="radio"
                    required
                    checked={r === role}
                    onChange={() => setRole(r)}
                  />
                  {roles[r][hi ? 1 : 0]}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="font-semibold mb-2">
              {t("How was your experience?", "आपका अनुभव कैसा रहा?")}
            </legend>
            <div className="flex gap-1 items-center">
              {[1, 2, 3, 4, 5].map((n) => (
                <label
                  key={n}
                  className="cursor-pointer rounded-xl p-2 has-[:focus-visible]:ring-2"
                >
                  <input
                    type="radio"
                    className="sr-only"
                    required
                    name="stars"
                    aria-label={n + t(" out of 5", " / 5 स्टार")}
                    checked={stars === n}
                    onChange={() => setStars(n)}
                  />
                  <Star
                    className={
                      "size-6 sm:size-7 " +
                      (n <= stars ? "fill-amber-400 text-amber-700" : "text-muted-foreground")
                    }
                  />
                </label>
              ))}
              <span className="text-sm" aria-live="polite">
                {stars > 0 ? stars + "/5" : ""}
              </span>
            </div>
          </fieldset>
          <label className="block">
            <strong>{t("Your review", "आपकी राय")}</strong>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className={field}
              rows={4}
              required
              minLength={15}
              maxLength={400}
              placeholder={t(
                "What worked? What could be better?",
                "क्या अच्छा लगा? कहाँ सुधार हो सकता है?",
              )}
            />
            <span className="text-xs text-muted-foreground">
              {t(
                "15–400 characters. Leave out contact details and addresses.",
                "15–400 अक्षर। पता या संपर्क जानकारी न लिखें।",
              )}
            </span>
          </label>
          <label className="flex gap-3 text-sm items-start">
            <input
              type="checkbox"
              checked={consent}
              required
              onChange={(e) => setConsent(e.target.checked)}
              className="size-5 shrink-0 accent-primary"
            />
            {t(
              "This is my own experience. I agree to publish my name, rating and review on RentalOS.",
              "यह मेरा अपना अनुभव है। मैं अपना नाम, रेटिंग और राय RentalOS पर प्रकाशित करने के लिए सहमत हूँ।",
            )}
          </label>
          <button
            className="bg-primary text-primary-foreground font-semibold rounded-full px-6 py-3 disabled:opacity-60"
            disabled={busy}
            type="submit"
          >
            {busy
              ? t("Saving…", "सहेज रहे हैं…")
              : role && saved.includes(role)
                ? t("Replace my review", "मेरी राय बदलें")
                : t("Publish review", "राय प्रकाशित करें")}
          </button>
          <p className="text-sm text-muted-foreground">
            {t(
              "Use this browser to replace or remove your review. A private key stays on this device.",
              "राय बदलने या हटाने के लिए इसी ब्राउज़र का उपयोग करें। इसकी निजी कुंजी इसी डिवाइस पर रहती है।",
            )}
          </p>
        </form>
      )}
      {issue && (
        <p role="alert" className="text-destructive text-sm">
          {issue}
        </p>
      )}
      {saved.map((r) => (
        <button
          type="button"
          key={r}
          disabled={busy}
          className="block text-sm underline"
          onClick={() => {
            if (window.confirm(t("Remove this review from RentalOS?", "RentalOS से यह राय हटाएँ?")))
              void send(r);
          }}
        >
          {t("Remove my review", "मेरी राय हटाएँ")} · {roles[r][hi ? 1 : 0]}
        </button>
      ))}
    </div>
  );
}
