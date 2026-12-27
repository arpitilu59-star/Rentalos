// The opaque fragment is never needed for access. Drop it before routing or telemetry.
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const u = new URL(path, "https://www.rentalos.in");
    if (u.pathname.startsWith("/join/"))
      return /^\/join\/property\/[0-9a-f-]{36}$/i.test(u.pathname) ? u.pathname : "/join";
    return path;
  } catch {
    return "/";
  }
}
