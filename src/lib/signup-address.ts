// Do not start a signup/resend for the reserved documentation domains rejected by mail providers.
// Existing logins stay available, including offline demo fixtures.
export function signupAddressIssue(raw: string): string | null {
  const value = raw.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
    return "Enter your email address in the Email field above.";
  if (/(?:@|\.)(?:example\.(?:com|org|net)|invalid|test|localhost|example)$/i.test(value))
    return "This is a sample address. Enter an email address where you can receive your RentalOS code.";
  return null;
}
