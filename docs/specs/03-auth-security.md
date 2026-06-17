# Spec 03 — Authentication & Security

> **Target files:**  
> - `src/stores/authStore.ts`  
> - `src/data/supabaseClient.ts`  
> - `src/data/secureStore.ts`  
> - `src/pages/LoginPage.tsx`

## Auth Provider

- **Google OAuth 2.0** via Supabase Auth
- Single sign-on button — no email/password registration

## Auth Flow Sequence

```
1. User clicks "Sign in with Google"
2. App calls supabase.auth.signInWithOAuth({ provider: 'google' })
3. Supabase redirects to system browser → Google OAuth consent
4. User approves → Google sends auth code to Supabase
5. Supabase exchanges code for tokens → returns to app via deep link
6. App stores access_token + refresh_token in tauri-plugin-store (encrypted)
7. App creates/updates local user profile
8. Redirect to Dashboard
```

## Supabase Client Setup

```typescript
// FILE: src/data/supabaseClient.ts
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    autoRefreshToken: true,
    persistSession: false, // We handle persistence manually via tauri-plugin-store
    detectSessionInUrl: true,
  },
});
```

## Secure Token Storage

```typescript
// FILE: src/data/secureStore.ts
import { Store } from '@tauri-apps/plugin-store';

const store = new Store('.auth.dat');

export const secureStore = {
  async saveSession(session: { access_token: string; refresh_token: string }) {
    await store.set('session', session);
    await store.save();
  },

  async getSession(): Promise<{ access_token: string; refresh_token: string } | null> {
    return await store.get('session');
  },

  async clearSession() {
    await store.delete('session');
    await store.save();
  },
};
```

## Auth Store Interface

```typescript
// FILE: src/stores/authStore.ts
interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;

  // Actions
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  restoreSession: () => Promise<void>;  // Called on app launch
  updateProfile: (updates: Partial<User>) => Promise<void>;
}
```

## Auth Guard

Implement in `src/App.tsx`:
- On app launch, call `authStore.restoreSession()`
- If no valid session → redirect to `/login`
- If valid session → redirect to `/dashboard`
- Wrap all authenticated routes in a guard component

## Security Rules

| Rule | Implementation |
|------|----------------|
| Never expose `service_role` key | Only `anon` key in client app |
| Token refresh | Supabase auto-refresh; fallback manual refresh on 401 |
| RLS enforcement | All data access controlled by Supabase RLS policies |
| Share code rate limiting | Implement in Supabase Edge Function (max 10 attempts/minute) |
| XSS prevention | React auto-escapes; no `dangerouslySetInnerHTML` without sanitization |

## Environment Variables

```env
# .env.local (NOT committed to git)
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

Add `.env.local` to `.gitignore`.
