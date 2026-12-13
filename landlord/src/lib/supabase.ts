import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { passwordGrantFetch } from "./password-fetch";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const configured = Boolean(url && key);

export const supabase = createClient(url || "https://invalid.local", key || "invalid", {
  global: { fetch: passwordGrantFetch(url || "https://invalid.local", (process.env.EXPO_PUBLIC_API_URL || "https://www.rentalos.in").replace(/\/+$/, "")) },
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
