import { create } from 'zustand';
import { invoke, isTauri } from '@tauri-apps/api/core';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile as updateFirebaseAuthProfile,
  User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  assertFirebaseConfigured,
  firebaseAuth,
  firestoreDb,
  getFirebasePublicConfig,
  stripUndefined,
} from '@/data/firebaseClient';
import { secureStore } from '@/data/secureStore';
import { User } from '@/types/models';

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  restoreSession: () => Promise<void>;
  updateProfile: (updates: Partial<User>) => Promise<void>;
  patchUser: (partial: Partial<User>) => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearError: () => void;
}

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'Email hoặc mật khẩu không đúng.',
  'auth/wrong-password': 'Mật khẩu không đúng.',
  'auth/user-not-found': 'Tài khoản không tồn tại.',
  'auth/email-already-in-use': 'Email này đã được đăng ký.',
  'auth/weak-password': 'Mật khẩu phải có ít nhất 6 ký tự.',
  'auth/invalid-email': 'Địa chỉ email không hợp lệ.',
  'auth/too-many-requests': 'Quá nhiều lần thử. Vui lòng đợi một lát rồi thử lại.',
  'auth/popup-closed-by-user': 'Cửa sổ đăng nhập Google đã bị đóng.',
  'auth/popup-blocked': 'Cửa sổ đăng nhập Google bị chặn trên bản Desktop. Vui lòng dùng đăng nhập bằng Email & Mật khẩu.',
  'auth/unauthorized-domain': 'Tên miền ứng dụng chưa được cấp phép cho đăng nhập Google. Vui lòng đăng nhập bằng Email & Mật khẩu hoặc thêm tauri.localhost vào Firebase Authorized Domains.',
  'auth/network-request-failed': 'Lỗi kết nối mạng. Vui lòng kiểm tra Internet.',
  'auth/operation-not-allowed': 'Phương thức đăng nhập này chưa được bật trên Firebase.',
};

function getErrorMessage(error: unknown): string {
  if (typeof error === 'string' && error.trim()) {
    return error;
  }

  if (error && typeof error === 'object' && 'code' in error) {
    const code = String((error as { code: unknown }).code);
    if (AUTH_ERROR_MESSAGES[code]) {
      return AUTH_ERROR_MESSAGES[code];
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Đăng nhập thất bại. Vui lòng thử lại.';
}

function mapFirebaseUser(fbUser: FirebaseUser): User {
  const now = new Date().toISOString();
  const fallbackName = fbUser.email ? fbUser.email.split('@')[0] : 'Learner';
  return {
    id: fbUser.uid,
    email: fbUser.email ?? '',
    display_name: fbUser.displayName?.trim() || fallbackName,
    avatar_url: fbUser.photoURL ?? null,
    created_at: fbUser.metadata.creationTime
      ? new Date(fbUser.metadata.creationTime).toISOString()
      : now,
    updated_at: now,
    pk_wins: 0,
    pk_losses: 0,
    pk_draws: 0,
  };
}

async function fetchProfileFromFirestore(uid: string): Promise<User | null> {
  try {
    const ref = doc(firestoreDb, 'qizz_profiles', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: uid,
      email: typeof data.email === 'string' ? data.email : '',
      display_name: typeof data.display_name === 'string' ? data.display_name : '',
      avatar_url: typeof data.avatar_url === 'string' ? data.avatar_url : null,
      created_at: typeof data.created_at === 'string' ? data.created_at : new Date().toISOString(),
      updated_at: typeof data.updated_at === 'string' ? data.updated_at : new Date().toISOString(),
      pk_wins: typeof data.pk_wins === 'number' ? data.pk_wins : 0,
      pk_losses: typeof data.pk_losses === 'number' ? data.pk_losses : 0,
      pk_draws: typeof data.pk_draws === 'number' ? data.pk_draws : 0,
    };
  } catch {
    return null;
  }
}

async function upsertProfileToFirestore(user: User): Promise<void> {
  const ref = doc(firestoreDb, 'qizz_profiles', user.id);
  await setDoc(
    ref,
    stripUndefined({
      id: user.id,
      email: user.email,
      display_name: user.display_name,
      avatar_url: user.avatar_url,
      created_at: user.created_at,
      updated_at: new Date().toISOString(),
      pk_wins: user.pk_wins ?? 0,
      pk_losses: user.pk_losses ?? 0,
      pk_draws: user.pk_draws ?? 0,
    }),
    { merge: true },
  );
}

async function syncAuthenticatedUser(fbUser: FirebaseUser, overrideDisplayName?: string): Promise<User> {
  const baseUser = mapFirebaseUser(fbUser);
  if (overrideDisplayName) {
    baseUser.display_name = overrideDisplayName;
  }

  let finalUser = baseUser;
  if (navigator.onLine) {
    const dbProfile = await fetchProfileFromFirestore(fbUser.uid);
    if (dbProfile) {
      finalUser = {
        ...baseUser,
        display_name: overrideDisplayName || dbProfile.display_name || baseUser.display_name,
        avatar_url: dbProfile.avatar_url ?? baseUser.avatar_url,
        created_at: dbProfile.created_at || baseUser.created_at,
        pk_wins: dbProfile.pk_wins ?? 0,
        pk_losses: dbProfile.pk_losses ?? 0,
        pk_draws: dbProfile.pk_draws ?? 0,
      };
    } else {
      try {
        await upsertProfileToFirestore(finalUser);
      } catch {
        // Offline or transient Firestore error: keep local user cached
      }
    }
  } else {
    const cached = await secureStore.getCachedUser();
    if (cached && cached.id === fbUser.uid) {
      finalUser = {
        ...baseUser,
        display_name: cached.display_name || baseUser.display_name,
        avatar_url: cached.avatar_url ?? baseUser.avatar_url,
        pk_wins: cached.pk_wins ?? 0,
        pk_losses: cached.pk_losses ?? 0,
        pk_draws: cached.pk_draws ?? 0,
      };
    }
  }

  await secureStore.saveCachedUser(finalUser);
  return finalUser;
}

let authUnsubscribe: (() => void) | null = null;
let refreshProfileInFlight: Promise<void> | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  isLoading: true,
  error: null,

  clearError() {
    set({ error: null });
  },

  async signInWithEmail(email, password) {
    set({ isLoading: true, error: null });
    try {
      assertFirebaseConfigured();
      const credential = await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
      const user = await syncAuthenticatedUser(credential.user);
      set({ user, isAuthenticated: true });
      window.dispatchEvent(new CustomEvent('qizz:sync-requested'));
    } catch (error) {
      set({ error: getErrorMessage(error) });
    } finally {
      set({ isLoading: false });
    }
  },

  async signUpWithEmail(email, password, displayName) {
    set({ isLoading: true, error: null });
    try {
      assertFirebaseConfigured();
      const trimmedName = displayName.trim();
      const credential = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
      if (trimmedName) {
        await updateFirebaseAuthProfile(credential.user, { displayName: trimmedName });
      }
      const user = await syncAuthenticatedUser(credential.user, trimmedName || undefined);
      await upsertProfileToFirestore(user);
      set({ user, isAuthenticated: true });
      window.dispatchEvent(new CustomEvent('qizz:sync-requested'));
    } catch (error) {
      set({ error: getErrorMessage(error) });
    } finally {
      set({ isLoading: false });
    }
  },

  async signInWithGoogle() {
    set({ isLoading: true, error: null });
    try {
      assertFirebaseConfigured();
      let result;
      if (isTauri()) {
        const tokens = await invoke<{ idToken: string | null; accessToken: string | null }>(
          'google_sign_in_desktop',
          { config: getFirebasePublicConfig() },
        );
        if (!tokens.idToken && !tokens.accessToken) {
          throw new Error('Không nhận được mã xác thực từ Google.');
        }
        const credential = GoogleAuthProvider.credential(tokens.idToken, tokens.accessToken);
        result = await signInWithCredential(firebaseAuth, credential);
      } else {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        result = await signInWithPopup(firebaseAuth, provider);
      }
      const user = await syncAuthenticatedUser(result.user);
      set({ user, isAuthenticated: true });
      window.dispatchEvent(new CustomEvent('qizz:sync-requested'));
    } catch (error) {
      set({ error: getErrorMessage(error) });
    } finally {
      set({ isLoading: false });
    }
  },

  async sendPasswordReset(email) {
    set({ isLoading: true, error: null });
    try {
      assertFirebaseConfigured();
      await sendPasswordResetEmail(firebaseAuth, email.trim());
      return true;
    } catch (error) {
      set({ error: getErrorMessage(error) });
      return false;
    } finally {
      set({ isLoading: false });
    }
  },

  async signOut() {
    set({ isLoading: true, error: null });
    try {
      await firebaseSignOut(firebaseAuth);
      await secureStore.clearSession();
      await secureStore.clearCachedUser();
      set({ user: null, isAuthenticated: false });
    } catch (error) {
      set({ error: getErrorMessage(error) });
    } finally {
      set({ isLoading: false });
    }
  },

  async restoreSession() {
    set({ isLoading: true, error: null });

    const cachedUser = await secureStore.getCachedUser();
    if (cachedUser && !navigator.onLine) {
      set({ user: cachedUser, isAuthenticated: true, isLoading: false });
      return;
    }

    if (authUnsubscribe) {
      authUnsubscribe();
      authUnsubscribe = null;
    }

    await new Promise<void>((resolve) => {
      let resolved = false;
      authUnsubscribe = onAuthStateChanged(
        firebaseAuth,
        async (fbUser) => {
          try {
            if (fbUser) {
              const user = await syncAuthenticatedUser(fbUser);
              set({ user, isAuthenticated: true, isLoading: false });
              window.dispatchEvent(new CustomEvent('qizz:sync-requested'));
            } else if (!navigator.onLine && cachedUser) {
              set({ user: cachedUser, isAuthenticated: true, isLoading: false });
            } else {
              set({ user: null, isAuthenticated: false, isLoading: false });
            }
          } catch (error) {
            if (cachedUser) {
              set({ user: cachedUser, isAuthenticated: true, isLoading: false });
            } else {
              set({ user: null, isAuthenticated: false, error: getErrorMessage(error), isLoading: false });
            }
          } finally {
            if (!resolved) {
              resolved = true;
              resolve();
            }
          }
        },
        (error) => {
          if (cachedUser) {
            set({ user: cachedUser, isAuthenticated: true, isLoading: false });
          } else {
            set({ user: null, isAuthenticated: false, error: getErrorMessage(error), isLoading: false });
          }
          if (!resolved) {
            resolved = true;
            resolve();
          }
        },
      );
    });
  },

  async updateProfile(updates) {
    const currentUser = get().user;
    if (!currentUser) {
      set({ error: 'Chưa đăng nhập.' });
      return;
    }

    set({ isLoading: true, error: null });

    try {
      const nextUser: User = {
        ...currentUser,
        ...updates,
        id: currentUser.id,
        email: currentUser.email,
        updated_at: new Date().toISOString(),
      };

      await secureStore.saveCachedUser(nextUser);

      if (firebaseAuth.currentUser) {
        await updateFirebaseAuthProfile(firebaseAuth.currentUser, {
          displayName: nextUser.display_name,
          photoURL: nextUser.avatar_url,
        }).catch(() => undefined);

        if (navigator.onLine) {
          await upsertProfileToFirestore(nextUser);
        }
      }

      set({ user: nextUser });
    } catch (error) {
      set({ error: getErrorMessage(error) });
    } finally {
      set({ isLoading: false });
    }
  },

  async patchUser(partial) {
    const currentUser = get().user;
    if (!currentUser) return;
    const nextUser: User = {
      ...currentUser,
      ...partial,
      id: currentUser.id,
      email: currentUser.email,
      updated_at: partial.updated_at ?? new Date().toISOString(),
    };
    set({ user: nextUser });
    await secureStore.saveCachedUser(nextUser);
  },

  async refreshProfile() {
    if (refreshProfileInFlight) {
      return refreshProfileInFlight;
    }

    refreshProfileInFlight = (async () => {
      const currentUser = get().user;
      const fbUid = firebaseAuth.currentUser?.uid ?? currentUser?.id;
      if (!fbUid || !navigator.onLine) return;

      const dbProfile = await fetchProfileFromFirestore(fbUid);
      if (!dbProfile) return;

      const latestUser = get().user;
      if (!latestUser || latestUser.id !== fbUid) return;

      const nextDisplayName = dbProfile.display_name || latestUser.display_name;
      const nextAvatarUrl = dbProfile.avatar_url ?? latestUser.avatar_url;
      const nextPkWins = Math.max(latestUser.pk_wins ?? 0, dbProfile.pk_wins ?? 0);
      const nextPkLosses = Math.max(latestUser.pk_losses ?? 0, dbProfile.pk_losses ?? 0);
      const nextPkDraws = Math.max(latestUser.pk_draws ?? 0, dbProfile.pk_draws ?? 0);
      const nextUpdatedAt =
        dbProfile.updated_at > latestUser.updated_at ? dbProfile.updated_at : latestUser.updated_at;

      const hasChanged =
        nextDisplayName !== latestUser.display_name ||
        nextAvatarUrl !== latestUser.avatar_url ||
        nextPkWins !== (latestUser.pk_wins ?? 0) ||
        nextPkLosses !== (latestUser.pk_losses ?? 0) ||
        nextPkDraws !== (latestUser.pk_draws ?? 0) ||
        nextUpdatedAt !== latestUser.updated_at;

      if (!hasChanged) return;

      const mergedUser: User = {
        ...latestUser,
        display_name: nextDisplayName,
        avatar_url: nextAvatarUrl,
        pk_wins: nextPkWins,
        pk_losses: nextPkLosses,
        pk_draws: nextPkDraws,
        updated_at: nextUpdatedAt,
      };

      set({ user: mergedUser });
      await secureStore.saveCachedUser(mergedUser);
    })().finally(() => {
      refreshProfileInFlight = null;
    });

    return refreshProfileInFlight;
  },
}));
