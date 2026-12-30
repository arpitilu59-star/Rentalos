// Android launcher assets. All geometry is in dp on a 108 by 108 canvas.
import sharp from "sharp";
import { mkdir } from "node:fs/promises";
const svg = (body) =>
  Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="1296" height="1296" viewBox="0 0 108 108">' +
      body +
      "</svg>",
  );
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
const gradient = (id, palette, radial = false) => {
  const tag = radial ? "radialGradient" : "linearGradient";
  return (
    "<" +
    tag +
    ' id="' +
    id +
    '" ' +
    (radial ? "" : 'x1="0" y1="0" x2=".55" y2="1"') +
    ">" +
    palette
      .map((c, i) => '<stop offset="' + i / (palette.length - 1) + '" stop-color="' + c + '"/>')
      .join("") +
    "</" +
    tag +
    ">"
  );
};
const glow = (x, y, r) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="url(#glow)"/>';
const star = (x, y, r) =>
  glow(x, y, r) +
  '<path transform="translate(' +
  x +
  " " +
  y +
  ") scale(" +
  r +
  ')" d="M-1 0Q0 -.04 0 -1 Q.03 -.04 1 0 Q.03 .04 0 1 Q-.03 .04 -1 0" fill="#fff7c6"/>';
function landscape(owner) {
  const tree =
    '<path d="M0 0L-2 4L-1 3.6L-3 7L-1.5 6.5L-4 10L0 9L4 10L1.4 6.5L3 7L1 3.6L2 4Z" fill="#133880" stroke="#d5eaff" stroke-width=".5"/>';
  const building =
    '<rect x="-2.6" y=".3" width="5.2" height="12" rx=".3" fill="#a65827"/><rect x="-3" width="6" height=".8" rx=".4" fill="white"/>' +
    repeat(
      8,
      (i) =>
        '<rect x="' +
        ((i % 2) * 2 - 1.4) +
        '" y="' +
        (1.6 + Math.floor(i / 2) * 2) +
        '" width=".76" height="1.2" fill="#ffe478"/>',
    );
  const burst = repeat(
    2,
    (i) =>
      '<g transform="translate(' +
      (i ? 76 : 32) +
      ' 34)">' +
      glow(0, 0, 6) +
      repeat(
        14,
        (j) =>
          '<path transform="rotate(' +
          (j * 360) / 14 +
          ')" d="M0 0 Q.2 -3 1 -' +
          (j % 2 ? 6 : 4) +
          '" stroke="#fff7c1" stroke-width=".28" fill="none"/>',
      ) +
      "</g>",
  );
  const lights =
    '<path d="M7 14Q54 38 101 14" fill="none" stroke="#ffe296" stroke-width=".2"/>' +
    repeat(11, (i) => {
      const x = 19 + i * 7,
        y = 27.3 - 12 * ((x - 54) / 47) ** 2;
      return (
        glow(x, y, 3.3) +
        '<path d="M' +
        x +
        " " +
        y +
        'v-1.5" stroke="#ffd761" stroke-width=".32"/><circle cx="' +
        x +
        '" cy="' +
        y +
        '" r=".72" fill="#fff6b5"/>'
      );
    });
  return svg(
    "<defs>" +
      gradient(
        "sky",
        owner
          ? ["#fff073", "#ffb10b", "#ef6800", "#9c3100"]
          : ["#094cb1", "#032885", "#02145d", "#010735"],
        true,
      ) +
      gradient("bank", ["#fff", "#b1cbfd", "#f5f6ff"]) +
      '<radialGradient id="glow"><stop stop-color="#ffffcb"/><stop offset=".25" stop-color="#ffdc69" stop-opacity=".71"/><stop offset="1" stop-color="#ff8b26" stop-opacity="0"/></radialGradient></defs><rect width="108" height="108" fill="url(#sky)"/>' +
      (owner
        ? glow(54, 80, 36) + '<circle cx="54" cy="82" r="6" fill="#ffffe8"/>' + burst
        : lights + star(30, 42, 4) + star(80, 50, 3.7) + star(64, 32, 2.2)) +
      repeat(
        84,
        (i) =>
          '<circle cx="' +
          (((i * 53.21) % 90) + 9) +
          '" cy="' +
          (((i * 24.417) % 75) + 9) +
          '" r="' +
          (0.065 + (i % 4) * 0.046) +
          '" fill="white" opacity=".74"/>',
      ) +
      repeat(
        10,
        (i) =>
          '<g transform="translate(' +
          (i < 5 ? 11 + i * 5 : 97 - (i - 5) * 5) +
          " " +
          (i % 2 ? 72 : 68) +
          ") scale(" +
          (i % 2 ? 0.88 : 1.2) +
          ')">' +
          (owner ? building : tree) +
          "</g>",
      ) +
      '<path fill="url(#bank)" d="M0 74Q26 77 53 79T108 72V108H0Z"/><path fill="url(#bank)" d="M0 78Q20 85 65 80T108 82V108H0Z"/>',
  );
}
function mark(owner, mono) {
  const paint = (color) => (mono ? "#ffffff" : color);
  const ink = paint(owner ? "url(#ink)" : "url(#ice)");
  const roof = paint("url(#roof)");
  const chimney = '<path fill="' + ink + '" d="M59 34H65V43L59 39Z"/>';
  const body =
    '<path fill="' +
    ink +
    '" d="M34 51 L41 45.3V76H35Q34 76 34 75Z M45 44H62C78 44 79 63 67.5 65.4L75.7 76H68.3L56.5 60H62C69.5 60 69.5 49.5 62 49.5H45Z"/>';
  const top =
    '<path fill="' +
    roof +
    '" d="M32 44L51 29.5Q52.4 28.8 54 30L69.6 43.4L61 42.8L52 35.9L32 51Z"/>';
  const slash = '<path fill="' + paint("url(#slash)") + '" d="M46 64H54L63 76H55Z"/>';
  const snow = mono
    ? ""
    : '<path fill="url(#snow)" d="M31.7 45.2Q30.8 42.7 33.3 41Q34.3 39 36.5 38.6Q38 36.6 40 35.5Q41.5 34.3 43.6 33.9Q45 32.4 46.4 31.7Q51 26.4 54 28.8Q56.3 30 57 32.2Q58.2 33.9 59.3 35L60 36.6L53 31.4Q52 30.6 51 31.1L32.4 45.3Z M58.3 34Q58.3 31.1 61 31.4Q62 30.7 63.4 31.6Q66 31.6 65.6 34.7Q62 34 58.3 34.7Z"/>';
  const symbol = owner
    ? '<path fill-rule="evenodd" fill="' +
      paint("#041934") +
      '" d="M52.8 53.8H62V58.4H60V56.7H58V58.4H56V56.7H52.8A4.45 4.45 0 1 1 52.8 53.8Z M50.9 55.25A2.15 2.15 0 1 0 46.6 55.25A2.15 2.15 0 1 0 50.9 55.25Z"/>'
    : repeat(
        4,
        (i) =>
          '<rect x="' +
          (46.4 + (i % 2) * 4.6) +
          '" y="' +
          (51.6 + Math.floor(i / 2) * 4.6) +
          '" width="3.5" height="3.5" rx=".2" fill="' +
          paint("url(#pane)") +
          '"/>',
      );
  return svg(
    "<defs>" +
      gradient("ink", ["#102f55", "#00122b"]) +
      gradient("ice", ["#fbfdff", "#ffffff", "#c9deff"]) +
      gradient("roof", ["#42e8ff", "#00c6ff", "#0457eb"]) +
      gradient("snow", ["#ffffff", "#fcfeff", "#96beff"]) +
      gradient("slash", ["#09dbff", "#165cff", "#7332ee"]) +
      gradient("pane", ["#fffde5", "#fff882", "#ffb100"], true) +
      '<radialGradient id="glow"><stop stop-color="#ffaa31" stop-opacity=".85"/><stop offset="1" stop-color="#f7822b" stop-opacity="0"/></radialGradient></defs>' +
      chimney +
      body +
      top +
      slash +
      snow +
      (owner || mono ? "" : glow(50.5, 55.5, 8)) +
      symbol,
  );
}
for (const app of ["mobile", "landlord"]) {
  const owner = app === "landlord",
    dest = app + "/assets/seasonal/winter-2027/";
  await mkdir(dest, { recursive: true });
  await sharp(landscape(owner))
    .removeAlpha()
    .png()
    .toFile(dest + "background.png");
  await sharp(mark(owner, false))
    .png()
    .toFile(dest + "foreground.png");
  await sharp(mark(owner, true))
    .png()
    .toFile(dest + "monochrome.png");
}
