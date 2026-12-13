/** Maps a notification's web link to the matching app screen. */
export function routeForLink(link: string | null | undefined): string {
  const l = link ?? "";
  const thread = /^\/myr\/roommate-chat\?t=([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(l);
  if (thread) return "/chat/" + thread[1];
  if (/roommate/.test(l)) return "/(tabs)/inbox";
  if (/rent|bill|payment/.test(l)) return "/bills";
  if (/maintenance|ticket/.test(l)) return "/maintenance";
  if (/booking/.test(l)) return "/bookings";
  return "/(tabs)/inbox";
}
