import { activeLanguage } from "./current-language";

export const reviewTime = () =>
  activeLanguage() === "hi"
    ? "आपका दस्तावेज़ जाँच में है। जाँच में 48 घंटे तक लग सकते हैं। इसे दोबारा न भेजें।"
    : "Verification can take up to 48 hours. No need to submit this document again.";
