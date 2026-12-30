// India closed testing. Match the submitted Play bundles, including while in review.
export const testApps = [
  {
    role: "tenant",
    release: "1.6.4",
    build: 23,
    title: "RentalOS",
    icon: "/brand/rentalos.webp",
    package: "in.rentalos.app",
  },
  {
    role: "partner",
    release: "1.6.4",
    build: 23,
    title: "RentalOS Partner",
    icon: "/brand/partner.webp",
    package: "in.rentalos.rentdesk",
  },
] as const;
export function testingLinks(app: (typeof testApps)[number]) {
  const listing = "https://play.google.com/store/apps/details?id=" + app.package;
  return {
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
