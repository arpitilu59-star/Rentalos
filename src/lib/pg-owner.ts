export function vacancyLoss(empty: number, rent: number, days: number) {
  if (
    ![empty, rent, days].every(Number.isSafeInteger) ||
    empty < 0 ||
    rent < 0 ||
    days < 0 ||
    empty > 10000 ||
    rent > 10000000 ||
    days > 366
  )
    return null;
  return Math.round((empty * rent * days) / 30);
}
export function pgOnboarding(hi: boolean) {
  const prompt = hi
    ? "नमस्ते, मुझे अपना पीजी जोड़ने में मदद चाहिए।"
    : "Hi, please help me set up my PG on RentalOS.";
  return "https://wa.me/918764121397?text=" + encodeURIComponent(prompt);
}
export function onboardingReply(raw: string) {
  const h = /पीजी|पी\.जी\./u.test(raw);
  if (
    !(h || /\b(?:pg|paying guest)\b/i.test(raw)) ||
    !/(?:help|onboard|set ?up|register|add my|listing kaise|jodna|madad|मदद|जोड़|कैसे|पंजीकरण)/iu.test(
      raw,
    )
  )
    return;
  return h
    ? [
        "पीजी जोड़ने के लिए RentalOS Partner खोलें।",
        "1. अपना खाता बनाएं और ईमेल की पुष्टि करें। https://www.rentalos.in/landlord/login?mode=signup",
        "2. प्रॉपर्टी में पीजी चुनें। पता और स्थान भरें।",
        "3. कमरा जोड़ें। बिस्तरों की संख्या, हर बिस्तर का किराया और बाकी शुल्क भरें। तस्वीरें और विवरण जाँचकर प्रकाशित करें।",
        "पहले अभ्यास करें https://www.rentalos.in/for-landlords?lang=hi#demo",
        "किसी से सहायता के लिए HUMAN लिखें। पासवर्ड या कोड साझा न करें।",
      ].join("\n")
    : [
        "Let's set up your PG in RentalOS Partner.",
        "1. Create your account and confirm your email at https://www.rentalos.in/landlord/login?mode=signup",
        "2. In Properties choose PG. Set the location and address.",
        "3. Add a room, bed count, rent per bed and other charges. Review the photos and details before publishing.",
        "Try a sample room first at https://www.rentalos.in/for-landlords#demo",
        "For a person, reply HUMAN. Keep your password and codes private.",
      ].join("\n");
}
