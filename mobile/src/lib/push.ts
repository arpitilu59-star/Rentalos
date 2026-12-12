import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";
import { api } from "./api";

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
    await api("push-token", { token, platform: Platform.OS });
    return "ready";
  } catch {
    return "failed";
  }
}

/** Calls `onLink` when the user taps a push notification. Returns an unsubscribe function. */
export function listenForNotificationTaps(onLink: (link: string | undefined) => void): () => void {
  let remove: (() => void) | null = null;
  let cancelled = false;
  void notifications().then((N) => {
    if (!N || cancelled) return;
    const sub = N.addNotificationResponseReceivedListener((r) => {
      onLink((r.notification.request.content.data as { link?: string } | undefined)?.link);
    });
    remove = () => sub.remove();
  });
  return () => {
    cancelled = true;
    remove?.();
  };
}
