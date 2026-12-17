import React, { createContext, useContext, useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import { focusManager, useQueryClient } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

type Ctx = { session: Session | null; loading: boolean; delayed: boolean; retry: () => void };
const AuthCtx = createContext<Ctx>({ session: null, loading: true, delayed: false, retry: () => {} });
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [delayed, setDelayed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    setDelayed(false);
    setAttempt(n => n + 1);
  };
  const queries = useQueryClient();
  useEffect(() => {
    let active = true;
    const timeout = setTimeout(() => setDelayed(true), 8000);
    let previousUser: string | undefined;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      if (!active) return;
      clearTimeout(timeout);
      setDelayed(false);
      const user = next?.user.id;
      if (previousUser && previousUser !== user) queries.clear();
      previousUser = user;
      setSession(next);
      setLoading(false);
    });
    return () => {
      active = false;
      clearTimeout(timeout);
      subscription.unsubscribe();
    };
  }, [queries, attempt]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    const updateFocus = (state: string) => focusManager.setFocused(state === "active");
    if (AppState.currentState) updateFocus(AppState.currentState);
    const listener = AppState.addEventListener("change", updateFocus);
    return () => listener.remove();
  }, []);
  return <AuthCtx.Provider value={{ session, loading, delayed, retry }}>{children}</AuthCtx.Provider>;
}
