import { create } from 'zustand';
import { openUrl } from '@tauri-apps/plugin-opener';
import { isTauri } from '@tauri-apps/api/core';
import { AuthError, User as SupabaseUser } from '@supabase/supabase-js';
import { assertSupabaseConfigured, supabase } from '@/data/supabaseClient';
import { secureStore } from '@/data/secureStore';
import { User } from '@/types/models';

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  restoreSession: () => Promise<void>;
  handleAuthCallback: () => Promise<void>;
  handleAuthCallbackUrl: (url: string) => Promise<void>;
  updateProfile: (updates: Partial<User>) => Promise<void>;
}

function getCallbackUrl(): string {
  if (isTauri()) {
    return 'qizz://auth/callback';
  }

  return `${window.location.origin}/auth/callback`;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof AuthError || error instanceof Error) {
    return error.message;
  }

  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message: unknown }).message;
    return typeof message === 'string' ? message : 'Authentication failed.';
  }

  return 'Authentication failed.';
}

function mapSupabaseUser(authUser: SupabaseUser): User {
  const now = new Date().toISOString();
  const metadata = authUser.user_metadata;
  const displayName = typeof metadata.full_name === 'string' ? metadata.full_name : '';
  const avatarUrl = typeof metadata.avatar_url === 'string' ? metadata.avatar_url : null;

  return {
    id: authUser.id,
    email: authUser.email ?? '',
    display_name: displayName,
    avatar_url: avatarUrl,
    created_at: authUser.created_at,
    updated_at: authUser.updated_at ?? now,
  };
}

/**
 * Fetch the user's saved profile from the DB.
 * Returns null if no profile row exists yet (first login).
 */
async function fetchProfileFromDB(userId: string): Promise<User | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();

  if (error || !data) return null;

  return {
    id: data.id,
    email: data.email ?? '',
    display_name: data.display_name ?? '',
    avatar_url: data.avatar_url ?? null,
    created_at: data.created_at,
    updated_at: data.updated_at,
  };
}

async function upsertProfile(user: User): Promise<void> {
  const { error } = await supabase.from('profiles').upsert({
    id: user.id,
    email: user.email,
    display_name: user.display_name,
    avatar_url: user.avatar_url,
    updated_at: new Date().toISOString(),
  });

  if (error) {
    throw error;
  }
}

async function openExternalUrl(url: string): Promise<void> {
  try {
    await openUrl(url);
  } catch {
    window.location.assign(url);
  }
}

async function persistSupabaseUser(): Promise<User> {
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session?.user) {
    throw error ?? new Error('No Supabase session was returned.');
  }

  const oauthUser = mapSupabaseUser(data.session.user);

  // Check if user already has a saved profile with custom avatar/name
  const dbProfile = await fetchProfileFromDB(oauthUser.id);

  let user: User;
  if (dbProfile) {
    // Preserve user's saved display_name and avatar_url from DB
    user = {
      ...oauthUser,
      display_name: dbProfile.display_name || oauthUser.display_name,
      avatar_url: dbProfile.avatar_url ?? oauthUser.avatar_url,
    };
  } else {
    // First login: save OAuth defaults to profiles table
    user = oauthUser;
    await upsertProfile(user);
  }

  await secureStore.saveSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });

  return user;
}

async function exchangeCallbackUrl(url: string): Promise<void> {
  const parsedUrl = new URL(url);
  const hashParams = new URLSearchParams(parsedUrl.hash.replace(/^#/, ''));
  const accessToken = hashParams.get('access_token');
  const refreshToken = hashParams.get('refresh_token');
  const code = parsedUrl.searchParams.get('code');

  if (accessToken && refreshToken) {
    const { error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });

    if (error) {
      throw error;
    }

    return;
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      throw error;
    }
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  isLoading: false,
  error: null,

  async signInWithGoogle() {
    set({ isLoading: true, error: null });

    try {
      assertSupabaseConfigured();

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: getCallbackUrl(),
          skipBrowserRedirect: true,
        },
      });

      if (error) {
        throw error;
      }

      if (!data.url) {
        throw new Error('Supabase did not return an OAuth URL.');
      }

      await openExternalUrl(data.url);
    } catch (error) {
      set({ error: getErrorMessage(error) });
    } finally {
      set({ isLoading: false });
    }
  },

  async signOut() {
    set({ isLoading: true, error: null });

    try {
      await supabase.auth.signOut();
      await secureStore.clearSession();
      set({ user: null, isAuthenticated: false });
    } catch (error) {
      set({ error: getErrorMessage(error) });
    } finally {
      set({ isLoading: false });
    }
  },

  async restoreSession() {
    set({ isLoading: true, error: null });

    try {
      const storedSession = await secureStore.getSession();

      if (!storedSession) {
        set({ user: null, isAuthenticated: false });
        return;
      }

      const { data, error } = await supabase.auth.setSession(storedSession);

      if (error || !data.session?.user) {
        await secureStore.clearSession();
        set({ user: null, isAuthenticated: false });
        return;
      }

      const user = mapSupabaseUser(data.session.user);
      await upsertProfile(user);
      await secureStore.saveSession({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      });
      set({ user, isAuthenticated: true });
    } catch (error) {
      set({ user: null, isAuthenticated: false, error: getErrorMessage(error) });
    } finally {
      set({ isLoading: false });
    }
  },

  async handleAuthCallback() {
    set({ isLoading: true, error: null });

    try {
      await exchangeCallbackUrl(window.location.href);
      const user = await persistSupabaseUser();
      set({ user, isAuthenticated: true });
      window.location.href = `${window.location.origin}/#/dashboard`;
    } catch (error) {
      set({ user: null, isAuthenticated: false, error: getErrorMessage(error) });
    } finally {
      set({ isLoading: false });
    }
  },

  async handleAuthCallbackUrl(url) {
    set({ isLoading: true, error: null });

    try {
      await exchangeCallbackUrl(url);
      const user = await persistSupabaseUser();
      set({ user, isAuthenticated: true });
      window.location.hash = '#/dashboard';
    } catch (error) {
      set({ user: null, isAuthenticated: false, error: getErrorMessage(error) });
    } finally {
      set({ isLoading: false });
    }
  },

  async updateProfile(updates) {
    const currentUser = get().user;

    if (!currentUser) {
      set({ error: 'No authenticated user.' });
      return;
    }

    set({ isLoading: true, error: null });

    try {
      const nextUser = {
        ...currentUser,
        ...updates,
        id: currentUser.id,
        email: currentUser.email,
        updated_at: new Date().toISOString(),
      };
      await upsertProfile(nextUser);
      set({ user: nextUser });
    } catch (error) {
      set({ error: getErrorMessage(error) });
    } finally {
      set({ isLoading: false });
    }
  },
}));
