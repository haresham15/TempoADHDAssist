"use client";

import { useCallback, useEffect, useState } from "react";
import type { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import { localStore } from "@/lib/crdt/indexedDbStore";
import {
  DopamineMenuSchema,
  StateBroadcastListSchema,
  DEFAULT_DOPAMINE_MENU,
  DEFAULT_STATE_BROADCASTS,
} from "@/lib/schemas/v5_1";

export type DopamineMenu = z.infer<typeof DopamineMenuSchema>;
export type StateBroadcastList = z.infer<typeof StateBroadcastListSchema>;

const MENU_KEY = "dopamine_menu";
const BROADCASTS_KEY = "state_broadcasts";

const defaultMenu = (): DopamineMenu => DopamineMenuSchema.parse(DEFAULT_DOPAMINE_MENU);
const defaultBroadcasts = (): StateBroadcastList => StateBroadcastListSchema.parse(DEFAULT_STATE_BROADCASTS);

async function getUserId(): Promise<string | null> {
  try {
    const { data } = await createClient().auth.getUser();
    return data.user?.id ?? null;
  } catch {
    return null;
  }
}

async function readLocal<T>(key: string, schema: z.ZodType<T>, fallback: () => T): Promise<T> {
  try {
    const stored = await localStore.getPref<unknown>(key);
    const parsed = schema.safeParse(stored);
    if (parsed.success) return parsed.data;
    const seed = fallback();
    await localStore.putPref(key, seed);
    return seed;
  } catch {
    return fallback();
  }
}

export function useUserPrefs() {
  const [dopamineMenu, setDopamineMenu] = useState<DopamineMenu>(defaultMenu);
  const [stateBroadcasts, setStateBroadcasts] = useState<StateBroadcastList>(defaultBroadcasts);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [menu, broadcasts] = await Promise.all([
        readLocal(MENU_KEY, DopamineMenuSchema, defaultMenu),
        readLocal(BROADCASTS_KEY, StateBroadcastListSchema, defaultBroadcasts),
      ]);
      if (cancelled) return;
      setDopamineMenu(menu);
      setStateBroadcasts(broadcasts);
      setLoading(false);

      const userId = await getUserId();
      if (!userId || cancelled) return;
      try {
        const { data, error } = await createClient()
          .from("user_settings")
          .select("dopamine_menu, state_broadcasts")
          .eq("user_id", userId)
          .maybeSingle();
        if (error) {
          console.warn("[useUserPrefs] Failed to load remote prefs:", error.message);
          return;
        }
        if (!data || cancelled) return;
        const m = DopamineMenuSchema.safeParse(data.dopamine_menu);
        if (m.success) {
          setDopamineMenu(m.data);
          await localStore.putPref(MENU_KEY, m.data).catch(() => {});
        }
        const b = StateBroadcastListSchema.safeParse(data.state_broadcasts);
        if (b.success) {
          setStateBroadcasts(b.data);
          await localStore.putPref(BROADCASTS_KEY, b.data).catch(() => {});
        }
      } catch {
        // Offline or no row yet: local values stand.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback(async (key: string, column: string, value: unknown) => {
    await localStore.putPref(key, value).catch(() => {});
    const userId = await getUserId();
    if (!userId) return;
    try {
      const { error } = await createClient()
        .from("user_settings")
        .upsert(
          { user_id: userId, [column]: value, updated_at: new Date().toISOString() },
          { onConflict: "user_id" }
        );
      if (error) {
        console.warn(`[useUserPrefs] Failed to persist ${column}:`, error.message);
      }
    } catch {
      // Local copy is already saved.
    }
  }, []);

  const saveDopamineMenu = useCallback(
    async (m: DopamineMenu) => {
      const parsed = DopamineMenuSchema.parse(m);
      setDopamineMenu(parsed);
      await persist(MENU_KEY, "dopamine_menu", parsed);
    },
    [persist]
  );

  const saveStateBroadcasts = useCallback(
    async (list: StateBroadcastList) => {
      const parsed = StateBroadcastListSchema.parse(list);
      setStateBroadcasts(parsed);
      await persist(BROADCASTS_KEY, "state_broadcasts", parsed);
    },
    [persist]
  );

  return { dopamineMenu, stateBroadcasts, saveDopamineMenu, saveStateBroadcasts, loading };
}
