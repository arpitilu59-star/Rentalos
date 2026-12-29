import { useLocalSearchParams } from "expo-router";
import { PhoneEntry } from "@/components/PhoneEntry";
export default function Login() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  return <PhoneEntry role="landlord" initialSignup={mode === "signup"} />;
}
