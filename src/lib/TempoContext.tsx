"use client";

import React, { createContext, useContext, useState, ReactNode, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

interface TempoContextType {
  userName: string;
  setUserName: (name: string) => void;
  ventContext: string;
  setVentContext: (context: string) => void;

  motion: string;
  setMotion: (m: string) => void;
  sound: boolean;
  setSound: (s: boolean) => void;
  contrast: string;
  setContrast: (c: string) => void;
  textSize: number;
  setTextSize: (s: number) => void;
  theme: string;
  setTheme: (t: string) => void;

  copingCard: string;
  setCopingCard: (card: string) => void;
}

export const DEFAULT_COPING_CARD = 
  "Dear future me: This is RSD talking. Your nervous system feels attacked right now, but this is not an emergency. You don't have to answer right away. Take three breaths before you send anything.";

const TempoContext = createContext<TempoContextType | undefined>(undefined);

export function TempoProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [userName, setUserName] = useState("");
  const [ventContext, setVentContext] = useState("");
  const [motion, setMotion] = useState("full");
  const [sound, setSound] = useState(true);
  const [contrast, setContrast] = useState("standard");
  const [textSize, setTextSize] = useState(0);
  const [theme, setTheme] = useState("light");
  const [copingCard, setCopingCard] = useState(DEFAULT_COPING_CARD);
  const [isLoaded, setIsLoaded] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const syncedSnapshotRef = useRef<{
    userId: string | null;
    userName: string;
    motion: string;
    textSize: number;
    theme: string;
    copingCard: string;
  }>({
    userId: null,
    userName: "",
    motion: "full",
    textSize: 0,
    theme: "light",
    copingCard: DEFAULT_COPING_CARD,
  });

  // Load from localStorage or Supabase on mount and react to auth changes
  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();

    const loadSettingsForUser = async (uid: string | null) => {
      if (uid) {
        setUserId(uid);
        const { data, error } = await supabase
          .from("user_settings")
          .select("user_name, motion, theme, text_size, coping_card")
          .eq("user_id", uid)
          .maybeSingle();

        if (cancelled) return;

        if (error) {
          console.warn("[TempoContext] Failed to load user_settings:", error.message);
        }

        if (data) {
          const nextName = typeof data.user_name === "string" ? data.user_name : "";
          const nextMotion = data.motion || "full";
          const nextTheme = data.theme || "light";
          const nextTextSize = data.text_size ? parseInt(data.text_size, 10) || 0 : 0;
          const nextCard = data.coping_card || DEFAULT_COPING_CARD;

          syncedSnapshotRef.current = {
            userId: uid,
            userName: nextName,
            motion: nextMotion,
            textSize: nextTextSize,
            theme: nextTheme,
            copingCard: nextCard,
          };

          setUserName(nextName);
          setMotion(nextMotion);
          setTheme(nextTheme);
          setTextSize(nextTextSize);
          setCopingCard(nextCard);
        } else if (!error) {
          syncedSnapshotRef.current = {
            userId: uid,
            userName,
            motion,
            textSize,
            theme,
            copingCard,
          };
          const { error: upsertErr } = await supabase
            .from("user_settings")
            .upsert({ user_id: uid }, { onConflict: "user_id" });
          if (upsertErr) {
            console.warn("[TempoContext] Failed to seed user_settings row:", upsertErr.message);
          }
        }
      } else {
        setUserId(null);
        syncedSnapshotRef.current.userId = null;

        const savedName = localStorage.getItem("tempo_userName");
        if (savedName !== null) setUserName(savedName);

        const savedMotion = localStorage.getItem("tempo_motion");
        if (savedMotion) setMotion(savedMotion);

        const savedTextSize = localStorage.getItem("tempo_textSize");
        if (savedTextSize) setTextSize(parseInt(savedTextSize, 10) || 0);

        const savedTheme = localStorage.getItem("tempo_theme");
        if (savedTheme) setTheme(savedTheme);

        const savedCard = localStorage.getItem("tempo_copingCard");
        if (savedCard) setCopingCard(savedCard);
      }

      const savedSound = localStorage.getItem("tempo_sound");
      if (savedSound) setSound(savedSound === "true");

      const savedContrast = localStorage.getItem("tempo_contrast");
      if (savedContrast) setContrast(savedContrast);

      if (!cancelled) setIsLoaded(true);
    };

    const redirectIfRecovery = (eventName?: string) => {
      if (typeof window === "undefined") return;
      const hashRecovery = window.location.hash.includes("type=recovery");
      const cookieRecovery = document.cookie.includes("tempo_auth_intent=recovery");
      if (eventName === "PASSWORD_RECOVERY" || hashRecovery || cookieRecovery) {
        document.cookie = "tempo_auth_intent=; path=/; max-age=0; SameSite=Lax";
        if (window.location.pathname !== "/profile") {
          router.replace("/profile?setup=password");
        }
      }
    };

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!cancelled) {
        void loadSettingsForUser(user?.id ?? null);
        if (user) redirectIfRecovery();
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!cancelled) {
        void loadSettingsForUser(session?.user?.id ?? null);
        if (session?.user) redirectIfRecovery(event);
      }
    });

    return () => {
      cancelled = true;
      authListener.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persistField = (field: string, value: string) => {
    if (!userId) return;
    const supabase = createClient();
    void supabase
      .from("user_settings")
      .upsert(
        { user_id: userId, [field]: value, updated_at: new Date().toISOString() },
        { onConflict: "user_id" }
      )
      .then(({ error }) => {
        if (error) {
          console.warn(`[TempoContext] Failed to save ${field}:`, error.message);
        }
      });
  };

  // Save changes & apply them to document only after initial load
  useEffect(() => {
    if (!isLoaded) return;
    localStorage.setItem("tempo_userName", userName);
    if (userId && syncedSnapshotRef.current.userId === userId && syncedSnapshotRef.current.userName !== userName) {
      syncedSnapshotRef.current.userName = userName;
      persistField("user_name", userName);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userName, isLoaded, userId]);

  useEffect(() => {
    if (!isLoaded) return;
    localStorage.setItem("tempo_motion", motion);
    document.documentElement.setAttribute("data-motion", motion);
    if (userId && syncedSnapshotRef.current.userId === userId && syncedSnapshotRef.current.motion !== motion) {
      syncedSnapshotRef.current.motion = motion;
      persistField("motion", motion);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion, isLoaded, userId]);

  useEffect(() => {
    if (!isLoaded) return;
    localStorage.setItem("tempo_sound", sound.toString());
  }, [sound, isLoaded]);

  useEffect(() => {
    if (!isLoaded) return;
    localStorage.setItem("tempo_contrast", contrast);
    document.documentElement.setAttribute("data-contrast", contrast);
  }, [contrast, isLoaded]);

  useEffect(() => {
    if (!isLoaded) return;
    localStorage.setItem("tempo_textSize", textSize.toString());
    document.documentElement.setAttribute("data-textsize", textSize.toString());
    if (userId && syncedSnapshotRef.current.userId === userId && syncedSnapshotRef.current.textSize !== textSize) {
      syncedSnapshotRef.current.textSize = textSize;
      persistField("text_size", textSize.toString());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textSize, isLoaded, userId]);

  useEffect(() => {
    if (!isLoaded) return;
    localStorage.setItem("tempo_theme", theme);
    document.documentElement.setAttribute("data-theme", theme);
    if (userId && syncedSnapshotRef.current.userId === userId && syncedSnapshotRef.current.theme !== theme) {
      syncedSnapshotRef.current.theme = theme;
      persistField("theme", theme);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, isLoaded, userId]);

  useEffect(() => {
    if (!isLoaded) return;
    localStorage.setItem("tempo_copingCard", copingCard);
    if (userId && syncedSnapshotRef.current.userId === userId && syncedSnapshotRef.current.copingCard !== copingCard) {
      syncedSnapshotRef.current.copingCard = copingCard;
      persistField("coping_card", copingCard);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [copingCard, isLoaded, userId]);

  return (
    <TempoContext.Provider value={{
      userName, setUserName,
      ventContext, setVentContext,
      motion, setMotion,
      sound, setSound,
      contrast, setContrast,
      textSize, setTextSize,
      theme, setTheme,
      copingCard, setCopingCard
    }}>
      {children}
    </TempoContext.Provider>
  );
}

export function useTempo() {
  const context = useContext(TempoContext);
  if (context === undefined) {
    throw new Error("useTempo must be used within a TempoProvider");
  }
  return context;
}
