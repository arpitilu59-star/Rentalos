import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight, Download, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { internalApps, testingLinks } from "@/lib/play-test";

export const Route = createFileRoute("/test")({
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
            {t("Android · Internal testing", "एंड्रॉइड · आंतरिक परीक्षण")}
          </p>
          <h1 className="my-3 text-3xl font-bold tracking-tight sm:text-5xl">
            {t("Which app are you testing?", "आप कौन सा ऐप जाँचना चाहते हैं?")}
          </h1>
          <p className="max-w-2xl leading-relaxed">
            {t(
              "Use the invited Google account in both Chrome and the Play Store. Accept the invitation for each app you want to test, then open it in Google Play.",
              "क्रोम और प्ले स्टोर में वही गूगल खाता चुनें जिस पर निमंत्रण मिला है। जिस ऐप को जाँचना है उसका निमंत्रण स्वीकार करें, फिर उसे प्ले स्टोर में खोलें।",
            )}
          </p>
        </div>
        <section className="grid gap-5 sm:grid-cols-2">
          {internalApps.map((app) => {
            const links = testingLinks(app);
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
                <p className="my-4 text-sm text-[#48655e]">
                  {t("Google Play may show", "प्ले स्टोर में यह नाम दिख सकता है")}{" "}
                  <strong className="break-all">{app.package} (unreviewed)</strong>
                </p>
                <a
                  href={links.invite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-auto flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#174e3b] px-4 py-3 text-center font-semibold text-white hover:bg-[#0c3528]"
                >
                  {t("1. Join the test", "1. परीक्षण में शामिल हों")}
                  <ArrowUpRight size={18} />
                </a>
                <a
                  href={android ? links.android : links.listing}
                  target={android ? undefined : "_blank"}
                  rel="noopener noreferrer"
                  className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-full border border-[#86a89b] px-4 py-3 text-center font-semibold hover:bg-[#eef4ee]"
                >
                  {t("2. Open in Play Store", "2. प्ले स्टोर में खोलें")}
                  <Download size={17} />
                </a>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-sm font-medium text-[#174e3b]">
                  <button
                    type="button"
                    className="min-h-11 underline underline-offset-4"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(links.invite);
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
        <aside className="mt-7 rounded-2xl bg-[#e9eee4] p-5 leading-relaxed">
          <h2 className="mb-2 font-bold">
            {t(
              "Seeing “Not Found” or “App not available”?",
              "“Not Found” या “App not available” दिख रहा है?",
            )}
          </h2>
          <p>
            {t(
              "Open rentalos.in/test in a fresh Chrome tab outside WhatsApp. Choose Join the test. Once you see “You’re a tester”, tap “Download test app” or return here and use step 2 on your Android phone.",
              "व्हाट्सऐप से बाहर क्रोम में नया टैब खोलकर rentalos.in/test पर जाएँ। पहला बटन दबाएँ। “You’re a tester” दिखने पर “Download test app” दबाएँ या इस पेज पर लौटकर अपने एंड्रॉइड फ़ोन पर दूसरा बटन दबाएँ।",
            )}
          </p>
          <p className="mt-3">
            {t(
              "Already joined? Check the account in the Play Store, then use step 2 to update. Keep your installed app. Only invited accounts can install. Need help?",
              "पहले से शामिल हैं? प्ले स्टोर का खाता जाँचें और अपडेट के लिए दूसरा बटन दबाएँ। ऐप हटाने की ज़रूरत नहीं है। केवल आमंत्रित खाते ही ऐप इंस्टॉल कर सकते हैं। सहायता के लिए",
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
