import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight, Download, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { internalApps, testingLinks } from "@/lib/play-test";

export const Route = createFileRoute("/test")({
  validateSearch: (s: Record<string, unknown>) => ({
    track: s.track === "closed" ? ("closed" as const) : undefined,
    app: s.app === "tenant" || s.app === "partner" ? s.app : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Test RentalOS on Android" },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "RentalOS & RentalOS Partner · Google Play testing" },
      {
        property: "og:description",
        content:
          "Select your app, join with your invited Google account and install from Google Play.",
      },
    ],
  }),
  component: TestApps,
});
function TestApps() {
  const { track, app: filter } = Route.useSearch();
  const closed = track === "closed";
  const [hi, setHi] = useState(false);
  const [android, setAndroid] = useState(false);
  const [copy, setCopy] = useState<{ role: string; ok: boolean } | null>(null);
  useEffect(() => {
    setAndroid(/Android/i.test(navigator.userAgent));
  }, []);
  const t = (en: string, h: string) => (hi ? h : en);
  return (
    <main lang={hi ? "hi" : "en"} className="min-h-screen bg-[#faf7f0] text-[#16382f]">
      <div className="mx-auto max-w-4xl px-5 pb-12">
        <nav className="flex items-center justify-between border-b border-[#dedcd1] py-5">
          <a href="/" className="flex items-center gap-2 text-xl font-bold">
            <img src="/brand/mark.webp" width="36" height="36" alt="" />
            RentalOS
          </a>
          <button
            className="rounded-full border border-[#b9c5b8] bg-[#fffefa] px-5 py-2.5 font-semibold"
            onClick={() => setHi(!hi)}
            lang={hi ? "en" : "hi"}
          >
            {hi ? "English" : "हिंदी"}
          </button>
        </nav>
        <div className="py-7 sm:py-10">
          <p className="flex items-center gap-2 text-sm font-semibold text-[#79283e]">
            <Smartphone size={17} />
            {closed
              ? t("Android · Closed testing · India", "एंड्रॉइड · सीमित परीक्षण · भारत")
              : t("Android · Internal testing", "एंड्रॉइड · आंतरिक परीक्षण")}
          </p>
          <h1 className="my-3 text-3xl font-bold tracking-tight sm:text-5xl">
            {closed
              ? t("Join the RentalOS closed test", "RentalOS के सीमित परीक्षण में शामिल हों")
              : t("Which app are you testing?", "आप कौन सा ऐप जाँचना चाहते हैं?")}
          </h1>
          <p className="max-w-2xl leading-relaxed">
            {t(
              "Use the invited Google account in both Chrome and the Play Store. Accept the invitation for each app you want to test, then open it in Google Play.",
              "क्रोम और प्ले स्टोर में वही गूगल खाता चुनें जिस पर निमंत्रण मिला है। जिस ऐप को जाँचना है उसका निमंत्रण स्वीकार करें, फिर उसे प्ले स्टोर में खोलें।",
            )}
          </p>
        </div>
        {closed && (
          <div className="mb-5 rounded-2xl border border-[#d2b575] bg-[#fff5dd] p-5 leading-relaxed">
            <strong>{t("Already an internal tester?", "पहले से आंतरिक परीक्षक हैं?")}</strong>
            <p>
              {t(
                "Wait for the closed release to be live. Then leave the internal test for this app before joining the closed test. Keep the same Google account enrolled for at least 14 consecutive days and try the app regularly.",
                "सीमित परीक्षण शुरू होने के बाद ही इस ऐप का आंतरिक परीक्षण छोड़ें। फिर उसी गूगल खाते से सीमित परीक्षण में शामिल हों। कम से कम 14 दिन लगातार जुड़े रहें और नियमित रूप से ऐप आज़माएँ।",
              )}
            </p>
            <p>
              {t(
                "Before Google approves the release, the invitation may show “App not available”.",
                "गूगल की मंज़ूरी से पहले आमंत्रण पर “App not available” दिख सकता है।",
              )}
            </p>
          </div>
        )}
        <section className={filter ? "mx-auto grid max-w-md" : "grid gap-5 sm:grid-cols-2"}>
          {internalApps
            .filter((a) => !filter || a.role === filter)
            .map((app) => {
              const links = testingLinks(app);
              const invite = closed ? links.closed : links.invite;
              const owner = app.role === "partner";
              return (
                <article
                  key={app.role}
                  className="flex flex-col rounded-3xl border border-[#dedcd1] bg-[#fffefa] p-5 shadow-sm sm:p-7"
                >
                  <div className="flex items-center gap-4">
                    <img
                      src={app.icon}
                      alt=""
                      width="66"
                      height="66"
                      className="size-16 rounded-2xl object-contain"
                    />
                    <div>
                      <p className="font-medium text-[#79283e]">
                        {owner
                          ? t("For owners", "मकान मालिकों के लिए")
                          : t("For tenants", "किरायेदारों के लिए")}
                      </p>
                      <h2 className="text-xl font-bold sm:text-2xl">{app.title}</h2>
                    </div>
                  </div>
                  {closed ? (
                    <a
                      href={links.invite}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="my-4 text-sm underline underline-offset-4"
                    >
                      {t("Check or leave internal testing", "आंतरिक परीक्षण देखें या छोड़ें")}
                    </a>
                  ) : (
                    <>
                      <p className="mb-1 mt-4 text-sm font-semibold text-[#174e3b]">
                        {t("Play test version", "परीक्षण संस्करण")} {app.release} ·{" "}
                        {t("Build", "बिल्ड")} {app.build}
                      </p>
                      <p className="mb-4 text-sm text-[#48655e]">
                        {t("Google Play may show", "प्ले स्टोर में यह नाम दिख सकता है")}{" "}
                        <strong className="break-all">{app.package} (unreviewed)</strong>
                      </p>
                    </>
                  )}
                  <a
                    href={invite}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-auto flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#174e3b] px-4 py-3 text-center font-semibold text-white hover:bg-[#0c3528]"
                  >
                    {t("1. Join or check access", "1. शामिल हों या पहुँच जाँचें")}
                    <ArrowUpRight size={18} />
                  </a>
                  <a
                    href={android ? links.android : links.listing}
                    target={android ? undefined : "_blank"}
                    rel="noopener noreferrer"
                    className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-full border border-[#86a89b] px-4 py-3 text-center font-semibold hover:bg-[#eef4ee]"
                  >
                    {t("2. Install or update on Play", "2. प्ले स्टोर से इंस्टॉल या अपडेट करें")}
                    <Download size={17} />
                  </a>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-sm font-medium text-[#174e3b]">
                    <button
                      type="button"
                      className="min-h-11 underline underline-offset-4"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(invite);
                          setCopy({ role: app.role, ok: true });
                        } catch {
                          setCopy({ role: app.role, ok: false });
                        }
                      }}
                    >
                      {t("Copy invite link", "आमंत्रण लिंक कॉपी करें")}
                    </button>
                    {android && (
                      <a
                        href={links.listing}
                        className="inline-flex min-h-11 items-center underline underline-offset-4"
                      >
                        {t("Open in browser", "ब्राउज़र में खोलें")}
                      </a>
                    )}
                  </div>
                  <div role="status" className="break-all text-center text-sm">
                    {copy?.role === app.role &&
                      (copy.ok ? (
                        t(
                          "Copied. Paste in Chrome with your invited account.",
                          "लिंक कॉपी हो गया। आमंत्रित खाते से क्रोम में खोलें।",
                        )
                      ) : (
                        <span className="select-all">{links.invite}</span>
                      ))}
                  </div>
                </article>
              );
            })}
        </section>
        {filter && (
          <a
            href={closed ? "/test?track=closed" : "/test"}
            className="block py-4 text-center underline"
          >
            {t("Show both apps", "दोनों ऐप देखें")}
          </a>
        )}
        <aside className="mt-7 rounded-2xl bg-[#e9eee4] p-5 leading-relaxed">
          <h2 className="mb-2 font-bold">
            {t(
              "Seeing “Not Found” or “App not available”?",
              "“Not Found” या “App not available” दिख रहा है?",
            )}
          </h2>
          <p>
            {t(
              "Open this page in Chrome outside WhatsApp. Use step 1 for the correct app. If you don’t see “You’re a tester”, switch to the invited Google account and accept the invitation. Then tap “Download test app” on that page.",
              "व्हाट्सऐप से बाहर क्रोम में यह पेज खोलें। सही ऐप का पहला बटन दबाएँ। अगर “You’re a tester” नहीं दिखता है तो आमंत्रित गूगल खाता चुनें और निमंत्रण स्वीकार करें। फिर उसी पेज पर “Download test app” दबाएँ।",
            )}
          </p>
          <h2 className="mb-2 mt-5 font-bold">
            {t(
              "Only seeing “Open” instead of “Update”?",
              "“अपडेट करें” की जगह “खोलें” दिख रहा है?",
            )}
          </h2>
          <p>
            {t(
              "Long-press the app icon, open App info and compare the version with the one above. If it matches, you already have this build. If it’s older, check the account under your Play Store profile, then try step 2 again. New releases can take time to appear.",
              "ऐप का चिह्न दबाकर रखें। ऐप की जानकारी खोलें और ऊपर दिए गए संस्करण से मिलाएँ। दोनों समान हैं तो यह संस्करण पहले से है। पुराना है तो प्ले स्टोर की प्रोफ़ाइल में खाता जाँचें और दूसरा बटन फिर दबाएँ। नया संस्करण दिखने में समय लग सकता है।",
            )}
          </p>
          <p className="mt-3">
            {t(
              "Still stuck? Keep the app installed. Send your phone model, app version and whether you installed from Google Play or an APK to",
              "समस्या बनी हुई है? ऐप न हटाएँ। फ़ोन का मॉडल, ऐप का संस्करण और ऐप प्ले स्टोर या एपीके में से किससे इंस्टॉल किया है, यह जानकारी यहाँ भेजें",
            )}{" "}
            <a className="font-semibold underline" href="mailto:support@rentalos.in">
              support@rentalos.in
            </a>
          </p>
        </aside>
      </div>
    </main>
  );
}
