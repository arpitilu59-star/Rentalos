// Accept only direct review forms. No redirect parameters, fragments or generic short links.
export function googleReviewLink(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const url = value.trim();
  return /^https:\/\/g\.page\/r\/[a-zA-Z0-9_-]{6,150}\/review\/?$/.test(url) ||
    /^https:\/\/search\.google\.com\/local\/writereview\?placeid=[a-zA-Z0-9_-]{8,200}$/.test(url)
    ? url : null;
}
