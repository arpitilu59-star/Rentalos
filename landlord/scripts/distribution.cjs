// Exclude the local installer from native module discovery on EAS store builds.
// Survey and review notifications fall back to Linking.openURL in open-notice.
const fs = require("node:fs");
const path = require("node:path");
if (process.env.EAS_BUILD === "true" && process.env.EXPO_PUBLIC_DISTRIBUTION === "play") {
  const file = path.resolve(__dirname, "../modules/rental-updater/expo-module.config.json");
  if (fs.existsSync(file)) fs.renameSync(file, file + ".disabled");
}
