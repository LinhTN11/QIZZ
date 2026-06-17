import { Store } from '@tauri-apps/plugin-store';
import { isTauri } from '@tauri-apps/api/core';
import { z } from 'zod';

const SESSION_KEY = 'session';
const AUTH_STORE_PATH = '.auth.dat';
const WEB_STORAGE_KEY = 'qizz.auth.session';

const StoredSessionSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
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
};
