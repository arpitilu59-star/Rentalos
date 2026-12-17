// Run in strict ESM like the deployed Node function. Running this through
// require() or a test bundler can hide a missing __dirname binding.
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

const root = process.argv[2] ?? ".output/server";
const dir = join(root, "_ssr");
const files = readdirSync(dir).filter((f) => /^tenant-meter-ocr\.server-.*\.mjs$/.test(f));
assert.equal(files.length, 1, "Expected a single bundled meter reader");
const { checkMeterPhoto } = await import(pathToFileURL(join(dir, files[0])).href);
const image = await sharp(Buffer.from(
  '<svg width="420" height="128" xmlns="http://www.w3.org/2000/svg"><rect width="420" height="128" fill="white"/><text x="30" y="97" font-family="Arial" font-size="90">123456</text></svg>',
)).jpeg().toBuffer();
assert.equal(await checkMeterPhoto(image, 123456), true);
assert.equal(await checkMeterPhoto(image, 123457), false);
console.log("Bundled meter reader accepted the correct reading and rejected a mismatch.");
