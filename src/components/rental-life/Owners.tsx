import { useState } from "react";
import { BedDouble, ArrowUpRight, ReceiptText, Calculator, Check, RotateCcw } from "lucide-react";
import { OwnerStories } from "@/components/OwnerStories";
import { pgOnboarding, vacancyLoss } from "@/lib/pg-owner";
import "./preview.css";
import "./owners.css";

const inr = (n: number) => "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
export function PgOwners({ hi }: { hi: boolean }) {
  const tr = (en: string, h: string) => (hi ? h : en);
  const signup = "/landlord/login?mode=signup";
  const [vac, setVac] = useState(["3", "6000", "15"]);
  const loss = vac.some((x) => !x)
    ? null
    : vacancyLoss(Number(vac[0]), Number(vac[1]), Number(vac[2]));
  const [beds, setBeds] = useState([true, true, false]);
  const [rent, setRent] = useState("6000");
  const [power, setPower] = useState("900");
  const [show, setShow] = useState(false);
  const count = beds.filter(Boolean).length;
  const canBill = !!count && Number(rent) > 0 && !!power;
  const names = hi ? ["नील", "रवि", "अमन"] : ["Neel", "Ravi", "Aman"];
  const num = (raw: string, n = 7) => raw.replace(/[^0-9]/g, "").slice(0, n);
  const guide = pgOnboarding(hi);
  return (
    <div className="rental-life pg-view" lang={hi ? "hi" : "en"}>
      <header>
        <div className="wrap nav">
          <a className="logo" href="/" aria-label="RentalOS">
            <img src="/rental-life/r.webp" width={42} height={42} alt="" />
            <span>entalos</span>
          </a>
          <div className="pg-nav">
            <a href="#demo">{tr("Try a demo", "डेमो")}</a>
            <a href="#calculator">{tr("Vacancy calculator", "खाली बिस्तरों का खर्च")}</a>
            <a href="#free">{tr("Free plan", "मुफ़्त योजना")}</a>
          </div>
          <div className="pg-actions">
            <a
              className="pg-lang"
              href={hi ? "/for-landlords" : "/for-landlords?lang=hi"}
              hrefLang={hi ? "en" : "hi"}
            >
              {hi ? "English" : "हिन्दी"}
            </a>
            <a className="pg-primary" href={signup}>
              {tr("Start free", "मुफ़्त शुरू करें")}
            </a>
          </div>
        </div>
      </header>
      <main className="wrap" id="main-content">
        <section className="pg-hero">
          <div>
            <div className="pg-kicker">
              RentalOS Partner · {tr("For PG owners", "पीजी मालिकों के लिए")}
            </div>
            <h1>
              {tr("Fill your beds.", "खाली बिस्तर भरें।")}
              <br />
              <em>{tr("Track every rupee.", "हर रुपये का हिसाब रखें।")}</em>
            </h1>
            <p>
              {tr(
                "List a shared room, see who lives there and split the electricity bill between occupied beds.",
                "कमरा सूची में जोड़ें, रहने वालों की जानकारी देखें और बिजली का बिल सभी किरायेदारों में बाँटें।",
              )}
            </p>
            <div className="pg-actions">
              <a className="pg-primary" href="#demo">
                {tr("Try Demo Without Registration", "बिना पंजीकरण डेमो देखें")}
              </a>
              <a className="pg-link" href={guide} target="_blank" rel="noopener noreferrer">
                {tr("Get help on WhatsApp", "WhatsApp पर मदद लें")} ↗
              </a>
            </div>
          </div>
          <div className="pg-photo">
            <img
              src="/rental-life/home.webp"
              alt={tr("Sunlit bedroom with a desk", "धूप से भरा कमरा")}
              fetchPriority="high"
              width="1774"
              height="887"
            />
            <a href="#calculator">
              <Calculator />
              <span>{tr("What does an empty bed cost?", "खाली बिस्तर से कितना नुकसान है?")}</span>
              <ArrowUpRight />
            </a>
          </div>
        </section>
        <section className="pg-work" id="demo">
          <div className="pg-copy">
            <span className="pg-kicker">
              {tr("Interactive demo · Sample data", "डेमो · उदाहरण के आँकड़े")}
            </span>
            <h2>
              {tr("One room.", "एक कमरा।")} <em>{tr("Separate bills.", "अलग-अलग बिल।")}</em>
            </h2>
            <p>
              {tr(
                "Tap a bed to mark it occupied or vacant. Change the rent or electricity cost, then preview the bills. Nothing is saved or sent.",
                "बिस्तर चुनकर उसे भरा या खाली करें। किराया या बिजली का खर्च बदलें और बिल देखें। यहाँ कुछ भी सहेजा या भेजा नहीं जाता।",
              )}
            </p>
            <button
              className="pg-link"
              onClick={() => {
                setBeds([true, true, false]);
                setRent("6000");
                setPower("900");
                setShow(false);
              }}
            >
              <RotateCcw />
              {tr("Reset demo", "फिर से शुरू करें")}
            </button>
          </div>
          <div className="pg-board">
            <div className="pg-row">
              <strong>{tr("Room 204", "कमरा 204")}</strong>
              <span aria-live="polite">
                {count} {tr("occupied", "भरे")} · {3 - count} {tr("vacant", "खाली")}
              </span>
            </div>
            <div className="pg-beds">
              {beds.map((taken, i) => (
                <button
                  key={i}
                  aria-pressed={taken}
                  aria-label={
                    tr("Bed ", "बिस्तर ") +
                    (i + 1) +
                    " " +
                    (taken ? names[i] : tr("Vacant", "खाली"))
                  }
                  onClick={() => {
                    setShow(false);
                    setBeds(beds.map((x, j) => (i === j ? !x : x)));
                  }}
                >
                  <BedDouble />
                  <span>{taken ? names[i] : tr("Vacant", "खाली")}</span>
                </button>
              ))}
            </div>
            <div className="pg-fields">
              <label>
                {tr("Monthly rent per bed (₹)", "प्रति बिस्तर मासिक किराया (₹)")}
                <input
                  inputMode="numeric"
                  value={rent}
                  onChange={(e) => {
                    setRent(num(e.target.value));
                    setShow(false);
                  }}
                />
              </label>
              <label>
                {tr("Room electricity (₹)", "कमरे की बिजली (₹)")}
                <input
                  inputMode="numeric"
                  value={power}
                  onChange={(e) => {
                    setPower(num(e.target.value));
                    setShow(false);
                  }}
                />
              </label>
            </div>
            <button className="pg-primary" disabled={!canBill} onClick={() => setShow(true)}>
              <ReceiptText />
              {tr("Preview bills", "बिल देखें")}
            </button>
            {!canBill && (
              <p>
                {tr(
                  "Select a bed, set a rent and enter the electricity cost.",
                  "एक बिस्तर चुनें और किराया व बिजली का खर्च भरें।",
                )}
              </p>
            )}
            {show && (
              <div aria-live="polite">
                {beds
                  .flatMap((v, i) => (v ? [names[i]] : []))
                  .map((name, i) => {
                    const split =
                      (Math.floor((Number(power) * 100) / count) +
                        (i < (Number(power) * 100) % count ? 1 : 0)) /
                      100;
                    return (
                      <div key={i} className="pg-row pg-total">
                        <span>
                          {name} · {inr(Number(rent))} + {inr(split)}
                        </span>
                        <b>{inr(Number(rent) + split)}</b>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </section>
        <section id="calculator" className="pg-work pg-calc">
          <div className="pg-copy">
            <span className="pg-kicker">
              {tr("Vacancy loss calculator", "खाली बिस्तरों का हिसाब")}
            </span>
            <h2>
              {tr("Rent you could be", "खाली बिस्तरों से")}{" "}
              <em>{tr("missing.", "कितना किराया छूटा?")}</em>
            </h2>
            <p>
              {tr(
                "Estimate missed rent using a 30-day month. For a whole property, count empty units and use their average monthly rent.",
                "30 दिन का महीना मानकर अनुमान लगाएँ। पूरी इमारत के लिए खाली कमरों की संख्या और उनका औसत मासिक किराया भरें।",
              )}
            </p>
          </div>
          <div>
            <div className="pg-fields">
              {[
                tr("Vacant beds or rooms", "खाली बिस्तर या कमरे"),
                tr("Rent per month (₹)", "प्रति माह किराया (₹)"),
                tr("Vacant days", "खाली दिन"),
              ].map((text, i) => (
                <label key={i}>
                  {text}
                  <input
                    inputMode="numeric"
                    value={vac[i]}
                    onChange={(e) =>
                      setVac(vac.map((v, j) => (j === i ? num(e.target.value, [5, 8, 3][i]) : v)))
                    }
                  />
                </label>
              ))}
            </div>
            <output aria-live="polite">
              {loss === null
                ? tr(
                    "Check each value. Use up to 366 days.",
                    "सभी मान जाँचें। अधिकतम 366 दिन भरें।",
                  )
                : inr(loss)}
            </output>
            <p>{tr("Estimated gross rent lost", "कुल छूटे किराये का अनुमान")}</p>
          </div>
        </section>
        <section id="free" className="pg-work">
          <div className="pg-copy">
            <span className="pg-kicker">{tr("Free plan", "मुफ़्त योजना")}</span>
            <h2>
              ₹0 <em>{tr("per month", "प्रति माह")}</em>
            </h2>
            <p>
              {tr(
                "Start with one property and up to 10 rooms. Automatic rent reminders, meter scanning and payment verification are paid features.",
                "एक प्रॉपर्टी और अधिकतम 10 कमरों से शुरुआत करें। अपने आप किराया याद दिलाने, मीटर की तस्वीर पढ़ने और भुगतान सत्यापन के लिए सशुल्क योजना चाहिए।",
              )}
            </p>
            <div className="pg-actions">
              <a className="pg-primary" href={signup}>
                {tr("List my PG", "मेरा पीजी जोड़ें")}
              </a>
              <a className="pg-link" href="/pricing">
                {tr("Compare plans", "योजनाएँ देखें")} →
              </a>
            </div>
          </div>
          <div className="pg-checks">
            {[
              tr("Keep bed availability up to date", "खाली बिस्तरों की जानकारी सही रखें"),
              tr("See requests for your rooms", "कमरों के लिए आए अनुरोध देखें"),
              tr("Set your rent and additional charges", "किराया और अतिरिक्त शुल्क तय करें"),
            ].map((x) => (
              <div key={x}>
                <Check />
                {x}
              </div>
            ))}
            <a href={guide} className="pg-link">
              {tr("Set up with WhatsApp", "WhatsApp से शुरुआत करें")} ↗
            </a>
          </div>
        </section>
        <OwnerStories hi={hi} />
      </main>
      <div className="pg-bottom wrap">
        <a href="/">RentalOS</a>
        <a href="/for-landlords?guide=1">{tr("Listing guide", "कमरा जोड़ने की विधि")}</a>
        <a href="/privacy">{tr("Privacy", "गोपनीयता")}</a>
        <a href="/contact">{tr("Contact us", "संपर्क करें")}</a>
      </div>
    </div>
  );
}
