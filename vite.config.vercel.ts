// Vercel build config — GitHub → Vercel deploy के लिए
// इस्तेमाल: repo में `vite.config.ts` को rename करके इस file का content उसमें डाल दें
// (या Vercel project settings → Build Command में:  vite build --config vite.config.vercel.ts)
//
// यह Cloudflare Workers की जगह Vercel का nitro preset use करता है।
// ⚠️ Lovable का अपना preview/publish Cloudflare पर चलता है — इसलिए इसे अलग file रखा गया है
// ताकि Lovable में कुछ न टूटे।
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

import { meterOcrRollup } from "./scripts/meter-ocr-rollup";

const nitro = {preset: "vercel", rollupConfig: meterOcrRollup};
export default defineConfig({
  nitro,
  tanstackStart: {
    server: { entry: "server" },
    target: "vercel",
  },
  vite: {
    ssr: { external: ["ffmpeg-static"] },
    // Cloudflare plugin Vercel build में नहीं चाहिए
    plugins: [],
  },
});
