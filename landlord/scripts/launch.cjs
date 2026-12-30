const fs = require("node:fs");
const path = require("node:path");
function applyLaunchTheme(android) {
  const res = path.join(android, "app/src/main/res");
  const styles = path.join(res, "values/styles.xml");
  const xml = fs.readFileSync(styles, "utf8");
  if (!xml.includes('name="Theme.App.SplashScreen"')) throw new Error("Launch theme missing");
  // Android masks its launcher foreground. Keep both launch themes on the regular mark.
  const winter = process.env.RENTALOS_LAUNCHER_ICON === "winter-2027";
  const mark = winter ? "@drawable/rentalos_original_mark" : "@mipmap/ic_launcher_foreground";
  if (winter) {
    const dest = path.join(res, "drawable-xxxhdpi");
    fs.mkdirSync(dest, {recursive: true});
    fs.copyFileSync(path.join(__dirname, "../assets/adaptive-icon.png"), path.join(dest, "rentalos_original_mark.png"));
  }
  fs.writeFileSync(path.join(res, "drawable/rentalos_start.xml"), `<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item android:drawable="@color/rentalos_start_background" />
    <item android:gravity="center" android:width="68dp" android:height="68dp" android:drawable="${mark}" />
</layer-list>`);
  for (const [dir, bg] of [["values", "#FFFAF8"], ["values-night", "#20151A"]]) {
    fs.mkdirSync(path.join(res, dir), { recursive: true });
    fs.writeFileSync(path.join(res, dir, "rentalos_launch.xml"), `<resources><color name="rentalos_start_background">${bg}</color></resources>`);
  }
  fs.writeFileSync(styles, xml.replace(/(<style name="Theme.App.SplashScreen"[^>]*>)[\s\S]*?<\/style>/,
    `$1
    <item name="android:windowBackground">@drawable/rentalos_start</item>
    <item name="android:windowSplashScreenBackground">@color/rentalos_start_background</item>
    <item name="android:windowSplashScreenAnimatedIcon">${mark}</item>
  </style>`));
}
if (require.main === module) applyLaunchTheme(path.resolve(__dirname, "../android"));
module.exports = config => {
  const { withFinalizedMod } = require("expo/config-plugins");
  return withFinalizedMod(config, ["android", async mod => {
    applyLaunchTheme(mod.modRequest.platformProjectRoot);
    return mod;
  }]);
};
