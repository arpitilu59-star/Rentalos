# Shared landlord and tenant language architecture

`shared/i18n/` is the canonical locale source. Run `node scripts/sync-locales.mjs` after changes; `--check` detects divergent app copies. App-local copies keep Expo cloud builds independent of monorepo resolution.

Both apps have a searchable global language catalog (ISO 639-1 plus scheduled Indian languages with three-letter codes), saved preferences, English fallback and RTL text direction. Language selection is available before landlord sign-in and in both apps' settings. Asynchronous preference loading cannot overwrite a selection made during startup.

Coverage is deliberately shown in the picker. Existing English/Hindi/Hinglish dictionaries are reused. Common navigation and settings labels have preview translations in 16 additional Indian/global languages. A language preference or translated navigation does **not** mean an entire app is translated. Missing text remains English. Names, user-entered charge descriptions, addresses and bank details are not machine-translated.

Before claiming full global-language launch: extract all remaining screen strings and native alerts into message keys, translate every key for each launch locale, validate placeholders and plural forms, add screenshot/RTL QA, and have native speakers review financial and verification wording. Languages without a translation pack must continue to show their fallback status. No external translation service is currently configured; do not send private tenant data to one.
