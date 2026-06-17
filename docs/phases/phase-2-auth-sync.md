# Phase 2 — Auth & Cloud Sync

> **Estimated effort:** ~15% of total  
> **Prerequisites:** Phase 1 complete  
> **Specs to read:** `03-auth-security.md`, `06-sync-engine.md`, `02-database-schema.md`

## Checklist

- [ ] **2.1** Set up Supabase project
  - Create project on supabase.com
  - Run cloud migrations (`001_initial_schema.sql`, `002_rls_policies.sql`, `003_functions.sql`)
  - Enable Google OAuth provider in Supabase Auth settings
  - Create `.env.local` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`
- [ ] **2.2** Implement Supabase client (`src/data/supabaseClient.ts`)
- [ ] **2.3** Implement secure token storage (`src/data/secureStore.ts`)
- [ ] **2.4** Implement `authStore.ts`
  - `signInWithGoogle()` — OAuth flow via system browser
  - `signOut()` — clear tokens + Supabase signOut
  - `restoreSession()` — check stored tokens on launch
  - `updateProfile()` — update display name/avatar
- [ ] **2.5** Build `LoginPage.tsx`
  - Google sign-in button (centered, premium styling)
  - App logo + tagline
  - Loading state during auth
- [ ] **2.6** Implement auth guard in `App.tsx`
  - Check auth on mount
  - Redirect to `/login` if not authenticated
  - Redirect to `/dashboard` after successful login
- [ ] **2.7** Implement sync engine (`src/engines/syncEngine.ts`)
  - `enqueueOperation()` — add to sync queue
  - `processQueue()` — process FIFO with field-level merge
  - `pullRemoteChanges()` — fetch updates since last sync
- [ ] **2.8** Implement sync repository (`src/data/repositories/syncRepository.ts`)
- [ ] **2.9** Implement `syncStore.ts`
  - Sync status indicator (idle/syncing/error)
  - Background sync on interval (5 min)
  - Sync on network reconnect
- [ ] **2.10** Wire repositories to sync engine
  - All write operations → `enqueueOperation()` → if online → `processQueue()`
- [ ] **2.11** Implement `useOnlineStatus` hook

## Gate Criteria

✅ Google OAuth sign-in works (opens browser, returns to app)  
✅ Tokens stored securely, session persists across app restarts  
✅ Creating a quiz locally appears in Supabase DB  
✅ Offline writes queue correctly and sync when online  
✅ Sync status indicator shows in sidebar
