import { Alert } from "react-native";
import { translateLoose } from "./translate";

import { activeLanguage } from "./current-language";

// Native alert dialogs live outside the React tree.
export const showAlert: typeof Alert.alert = (title, message, buttons, options) => {
  const language = activeLanguage();
  Alert.alert(translateLoose(title, language), message && translateLoose(message, language),
    buttons?.map(button => ({ ...button, text: button.text && translateLoose(button.text, language) })), options);
};
