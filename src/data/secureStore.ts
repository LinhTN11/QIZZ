import { Store } from '@tauri-apps/plugin-store';
import { isTauri } from '@tauri-apps/api/core';
import { z } from 'zod';
import { User } from '@/types/models';

const SESSION_KEY = 'session';
const CACHED_USER_KEY = 'cached_user';
const AUTH_STORE_PATH = '.auth.dat';
const WEB_STORAGE_KEY = 'qizz.auth.session';
const WEB_USER_STORAGE_KEY = 'qizz.auth.cached_user';

const StoredSessionSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
});

const CachedUserSchema = z.object({
  id: z.string().min(1),
  email: z.string(),
  display_name: z.string(),
  avatar_url: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  pk_wins: z.number().optional(),
  pk_losses: z.number().optional(),
  pk_draws: z.number().optional(),
});

export type StoredSession = z.infer<typeof StoredSessionSchema>;

let storePromise: Promise<Store> | null = null;

async function getStore(): Promise<Store> {
  if (!storePromise) {
    storePromise = Store.load(AUTH_STORE_PATH, {
      defaults: {},
      autoSave: false,
    });
  }

  return storePromise;
}

export const secureStore = {
  async saveSession(session: StoredSession): Promise<void> {
    if (!isTauri()) {
      window.localStorage.setItem(WEB_STORAGE_KEY, JSON.stringify(session));
      return;
    }

    const store = await getStore();
    await store.set(SESSION_KEY, session);
    await store.save();
  },

  async getSession(): Promise<StoredSession | null> {
    if (!isTauri()) {
      const value = window.localStorage.getItem(WEB_STORAGE_KEY);
      const parsedJson: unknown = value ? JSON.parse(value) : null;
      const parsedSession = StoredSessionSchema.safeParse(parsedJson);
      return parsedSession.success ? parsedSession.data : null;
    }

    const store = await getStore();
    const value = await store.get<unknown>(SESSION_KEY);
    const parsed = StoredSessionSchema.safeParse(value);
    return parsed.success ? parsed.data : null;
  },

  async clearSession(): Promise<void> {
    if (!isTauri()) {
      window.localStorage.removeItem(WEB_STORAGE_KEY);
      return;
    }

    const store = await getStore();
    await store.delete(SESSION_KEY);
    await store.save();
  },

  async saveCachedUser(user: User): Promise<void> {
    if (!isTauri()) {
      window.localStorage.setItem(WEB_USER_STORAGE_KEY, JSON.stringify(user));
      return;
    }

    const store = await getStore();
    await store.set(CACHED_USER_KEY, user);
    await store.save();
  },

  async getCachedUser(): Promise<User | null> {
    if (!isTauri()) {
      const raw = window.localStorage.getItem(WEB_USER_STORAGE_KEY);
      if (!raw) return null;
      try {
        const parsed = CachedUserSchema.safeParse(JSON.parse(raw));
        return parsed.success ? parsed.data : null;
      } catch {
        return null;
      }
    }

    const store = await getStore();
    const value = await store.get<unknown>(CACHED_USER_KEY);
    const parsed = CachedUserSchema.safeParse(value);
    return parsed.success ? parsed.data : null;
  },

  async clearCachedUser(): Promise<void> {
    if (!isTauri()) {
      window.localStorage.removeItem(WEB_USER_STORAGE_KEY);
      return;
    }

    const store = await getStore();
    await store.delete(CACHED_USER_KEY);
    await store.save();
  },
};
