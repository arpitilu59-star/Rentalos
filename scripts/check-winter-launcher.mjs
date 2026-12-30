import sharp from "sharp";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const layers = [];
const header = (x, y, text, size = 14) =>
  '<text x="' +
  x +
  '" y="' +
  y +
  '" fill="#f6f4fc" font-family="Arial" font-size="' +
  size +
  '">' +
  text +
  "</text>";
let label = header(30, 36, "RentalOS   /   Android launcher preview", 22);
const labels = ["Circle", "Squircle", "Rounded", "Themed"];
for (const [i, a] of ["mobile", "landlord"].entries()) {
  const folder = a + "/assets/seasonal/winter-2027/";
  const assets = (name) => folder + name + ".png";
  const [fg, bg, mono] = ["foreground", "background", "monochrome"].map((name) =>
    sharp(assets(name)),
  );
  for (const [idx, item] of [fg, bg, mono].entries()) {
    const info = await item.metadata();
    assert.equal(info.width, 1296);
    assert.equal(info.height, 1296);
    assert.equal(info.hasAlpha, idx !== 1);
    if (idx === 1) continue;
    const raw = await item.clone().ensureAlpha().raw().toBuffer();
    let distance = 0,
      pixels = 0;
    for (let p = 0; p < raw.length; p += 4) {
      if (raw[p + 3] < 5) continue;
      if (idx === 2) assert.equal(raw[p] + raw[p + 1] + raw[p + 2], 765);
      const x = (p / 4) % 1296,
        y = Math.floor(p / 4 / 1296);
      distance = Math.max(distance, Math.hypot(x - 647.5, y - 647.5) / 12);
      pixels++;
    }
    console.log(a, idx ? "mono" : "foreground", distance.toFixed(2), "dp");
    assert(distance < 33 && pixels > 90000);
  }
  const img = await bg
    .composite([{ input: await fg.png().toBuffer() }])
    .png()
    .toBuffer();
  const tint = await mono.linear([0, 0, 0, 1], [23, 55, 73, 0]).png().toBuffer();
  const themed = await sharp({
    create: { width: 1296, height: 1296, channels: 3, background: "#bde2f4" },
  })
    .composite([{ input: tint }])
    .png()
    .toBuffer();
  const box = { left: 216, top: 216, width: 864, height: 864 };
  const scaled = async (input, n) => sharp(input).extract(box).resize(n).png().toBuffer();
  const y = 75 + 225 * i;
  label += header(30, y, i ? "RentalOS Partner   /   Key" : "RentalOS   /   Window", 17);
  layers.push({ input: await scaled(img, 170), left: 30, top: y + 15 });
  for (let j = 0; j < 4; j++) {
    const x = 289 + j * 123;
    label += header(x - 21, y + 38, labels[j]);
    for (const n of [48, 64]) {
      const shape =
        j === 1
          ? '<path d="M50 0C89 0 100 11 100 50S89 100 50 100 0 89 0 50 11 0 50 0Z"/>'
          : '<rect width="100" height="100" rx="' + (j === 2 ? 22 : 50) + '"/>';
      const mask = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="' +
          n +
          '" height="' +
          n +
          '" viewBox="0 0 100 100">' +
          shape +
          "</svg>",
      );
      layers.push({
        input: await sharp(await scaled(j === 3 ? themed : img, n))
          .composite([{ input: mask, blend: "dest-in" }])
          .png()
          .toBuffer(),
        left: x - n / 2,
        top: y + (n === 48 ? 117 : 45),
      });
    }
  }
  label += header(210, y + 84, "64", 12) + header(210, y + 147, "48", 12);
  const config = createRequire(resolve(a, "package.json"))("@expo/config");
  for (const winter of [false, true])
    for (const play of [false, true]) {
      process.env.EXPO_PUBLIC_DISTRIBUTION = play ? "play" : "direct";
      process.env.RENTALOS_LAUNCHER_ICON = winter ? "winter-2027" : "normal";
      const { exp } = config.getConfig(resolve(a), { skipSDKVersionRequirement: true });
      const ref = JSON.parse(await readFile(a + "/app.json", "utf8")).expo;
      assert.deepEqual(exp.ios, ref.ios);
      assert.equal(exp.icon, ref.icon);
      assert.equal(exp.android.package, ref.android.package);
      assert.equal(exp.android.versionCode, ref.android.versionCode);
      assert.equal(
        !!exp.android.blockedPermissions?.includes("android.permission.REQUEST_INSTALL_PACKAGES"),
        play,
      );
      if (winter) {
        for (const layer of ["foregroundImage", "backgroundImage", "monochromeImage"])
          assert(exp.android.adaptiveIcon[layer].includes("winter-2027"));
        assert(exp.android.icon.endsWith("/winter-2027/icon.png"));
      } else assert.deepEqual(exp.android.adaptiveIcon, ref.android.adaptiveIcon);
      console.log(a, winter ? "winter" : "default", play ? "play" : "direct", "OK");
    }
}
const poster = Buffer.from(
  '<svg width="750" height="518" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#111a30"/>' +
    label +
    "</svg>",
);
await sharp(poster)
  .composite(layers)
  .png()
  .toFile(process.argv[2] || "launcher-preview.png");
