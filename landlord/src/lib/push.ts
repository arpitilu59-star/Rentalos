import Constants, { ExecutionEnvironment } from "expo-constants";
import { AppState, Platform } from "react-native";
import { api } from "./api";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";

const deviceTokenKey = "rentalos.push.token";

/** Expo Go has no push support (and its notifications native module is missing), so never even load it there. */
export const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

async function notifications() {
  if (inExpoGo) return null;
  try {
    const N = await import("expo-notifications");
    N.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    });
    return N;
  } catch {
    return null;
  }
}

export type PushStatus = "ready" | "denied" | "channel-off" | "unavailable" | "failed";

export async function registerForPush(prompt = true): Promise<PushStatus> {
  try {
    const N = await notifications();
    if (!N || Platform.OS === "web") return "unavailable";
    if (Platform.OS === "android") {
      await N.setNotificationChannelAsync("default", {
        name: "RentalOS alerts",
        importance: N.AndroidImportance.HIGH,
        sound: "default",
      });
    }
    let permission = await N.getPermissionsAsync();
    if (prompt && !permission.granted && permission.canAskAgain) permission = await N.requestPermissionsAsync();
    if (!permission.granted) return "denied";
    if (Platform.OS === "android") {
      const channel = await N.getNotificationChannelAsync("default");
      if (channel?.importance === N.AndroidImportance.NONE) return "channel-off";
    }
    const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) return "failed";
    const { data: token } = await N.getExpoPushTokenAsync({ projectId });
    await AsyncStorage.setItem(deviceTokenKey, token);
    await api("push-token", { token, platform: Platform.OS, appRole: "landlord" });
    return "ready";
  } catch {
    return "failed";
  }
}

export function keepPushRegistration(userId: string) {
  let active = true;
  let running = false;
  let lastSuccess = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let delay = 15000;
  const refresh = async (prompt = false) => {
    if (!active || running || (!prompt && Date.now() - lastSuccess < 60000)) return;
    running = true;
    try {
      const { data } = await supabase.auth.getSession();
      if (!active || data.session?.user.id !== userId) return;
      const result = await registerForPush(prompt);
      if (result === "ready") { lastSuccess = Date.now(); delay = 15000; }
      else if (result === "failed" && active && AppState.currentState === "active") {
        clearTimeout(retry);
        retry = setTimeout(() => { if (AppState.currentState === "active") void refresh(); }, delay);
        delay = Math.min(300000, delay * 2);
      }
    } catch { /* A later foreground event retries session access. */ } finally { running = false; }
  };
  void refresh(true);
  const listener = AppState.addEventListener("change", state => { if (state === "active") void refresh(); });
  return () => { active = false; clearTimeout(retry); listener.remove(); };
}

export type PhoneCheck = PushStatus | "queued" | "recent" | "muted" | "quiet" | "unregistered";
export async function checkPhoneDelivery(): Promise<PhoneCheck> {
  const registration = await registerForPush();
  if (registration !== "ready") return registration;
  try {
    const token = await AsyncStorage.getItem(deviceTokenKey);
    const result = await api<{ status: PhoneCheck }>("push/check", { token, appRole: "landlord" });
    return result.status;
  } catch { return "failed"; }
}

/** Remove the signed-in account's registration before its session is closed. */
export async function signOutFromDevice() {
  try {
    const token = await AsyncStorage.getItem(deviceTokenKey);
    if (token) {
      await api("push-token/remove", { token });
      await AsyncStorage.removeItem(deviceTokenKey);
    }
  } catch {
    // Offline sign-out can still invalidate the native registration.
    const N = await notifications();
    await N?.unregisterForNotificationsAsync().catch(() => undefined);
  }
  return supabase.auth.signOut();
}

export function listenForNotificationTaps(onLink: (notice: import("./notification-destination").Notice) => void): () => void {
  let remove: (() => void) | undefined;
  let cancelled = false;
  void notifications().then((N) => {
    if (!N || cancelled) return;
    let handled: string | undefined;
    const respond = (r: import("expo-notifications").NotificationResponse | null) => {
      if (!r || cancelled || r.actionIdentifier !== N.DEFAULT_ACTION_IDENTIFIER) return;
      const request = r.notification.request;
      if (handled === request.identifier) return;
      handled = request.identifier;
      N.clearLastNotificationResponse();
      const data=request.content.data;
      const str=(value:unknown)=>typeof value==="string"?value:undefined;
      onLink({link:str(data?.link),kind:str(data?.kind),id:str(data?.id),title:request.content.title??undefined,body:request.content.body});
    };
    const sub = N.addNotificationResponseReceivedListener(respond);
    remove = () => sub.remove();
    respond(N.getLastNotificationResponse());
  });
  return () => {
    cancelled = true;
    remove?.();
  };
}
