import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";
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

export async function registerForPush(): Promise<PushStatus> {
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
    if (!permission.granted && permission.canAskAgain) permission = await N.requestPermissionsAsync();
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

export function listenForNotificationTaps(onLink: (link: string | undefined) => void): () => void {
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
      const link = request.content.data?.link;
      onLink(typeof link === "string" ? link : undefined);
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
