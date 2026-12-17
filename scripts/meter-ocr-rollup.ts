// The embedded LSTM build runs in a Node ESM function. Its Emscripten
// bootstrap reads CommonJS __dirname even though the WASM is embedded.
// Limit the substitution to that vendor module, never the global runtime.
export const meterOcrRollup = {
  plugins: [{
    name: "rentalos-meter-ocr-esm",
    transform(code: string, id: string) {
      if (!id.replace(/\\/g, "/").endsWith("/tesseract.js-core/tesseract-core-lstm.wasm.js")) return;
      return { code: code.replace(/\b__dirname\b/g, "process.cwd()"), map: null };
    },
  }],
};
