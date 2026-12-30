// Update these only after Play confirms availability on the internal track.
export const internalApps = [
  {
    role: "tenant",
    release: "1.6.1",
    build: 20,
    title: "RentalOS",
    icon: "/brand/rentalos.webp",
    package: "in.rentalos.app",
    track: "4700419892470828856",
  },
  {
    role: "partner",
    release: "1.6.1",
    build: 20,
    title: "RentalOS Partner",
    icon: "/brand/partner.webp",
    package: "in.rentalos.rentdesk",
    track: "4700073935716878377",
  },
] as const;
export function testingLinks(app: (typeof internalApps)[number]) {
  const listing = "https://play.google.com/store/apps/details?id=" + app.package;
  return {
    invite: "https://play.google.com/apps/internaltest/" + app.track,
    closed: "https://play.google.com/apps/testing/" + app.package,
    listing,
    android:
      "intent://play.google.com/store/apps/details?id=" +
      app.package +
      "#Intent;scheme=https;package=com.android.vending;S.browser_fallback_url=" +
      encodeURIComponent(listing) +
      ";end",
  };
}
