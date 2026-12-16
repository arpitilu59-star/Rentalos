import { Alert, Linking } from "react-native";
import { activeLanguage } from "./current-language";

// Only RentalOS form IDs may open the browser from a notification.
export function openSurvey(link?: string | null) {
  if (!link || !/^\/survey\?form=[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(link)) return false;
  const lang = activeLanguage() === "hi" ? "hi" : "en";
  const url = "https://www.rentalos.in" + link + "&source=app&lang=" + lang;
  void Linking.openURL(url).catch(() => Alert.alert("RentalOS", url));
  return true;
}
