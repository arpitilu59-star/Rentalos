// EAS packages mobile/ alone. Vercel builds the web without Expo installed.
// The portable modules have no SDK imports and the parity test checks both copies.
import { copyFileSync } from "node:fs";

for (const name of ["session-channel", "roommate-events"]) {
  copyFileSync(new URL('../src/lib/' + name + '.ts', import.meta.url),
    new URL('../mobile/src/lib/' + name + '.ts', import.meta.url));
}
