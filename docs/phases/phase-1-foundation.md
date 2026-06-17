# Phase 1 — Foundation

> **Estimated effort:** ~20% of total  
> **Prerequisites:** None  
> **Specs to read:** `01-data-models.md`, `02-database-schema.md`, `08-ui-design-system.md`

## Checklist

- [ ] **1.1** Initialize Tauri 2 + React 19 + Vite 6 project
  - Use `pnpm create tauri-app` with React + TypeScript template
  - Configure `tauri.conf.json` with app name "QIZZ", window size 1200x800
- [ ] **1.2** Install all dependencies (exact versions from `AGENT_README.md`)
- [ ] **1.3** Configure TypeScript (`tsconfig.json`)
  - `strict: true`, `strictNullChecks: true`
  - Path alias: `@/*` → `src/*`
- [ ] **1.4** Define all TypeScript interfaces in `src/types/models.ts`
  - Copy from `docs/specs/01-data-models.md`
- [ ] **1.5** Set up SQLite local schema
  - Create migration file: `src-tauri/src/migrations/001_local_schema.sql`
  - Copy from `docs/specs/02-database-schema.md` (SQLite section)
- [ ] **1.6** Implement `src/data/localDb.ts`
  - Initialize SQLite via `tauri-plugin-sql`
  - Run migrations on first launch
  - Provide generic CRUD helpers
- [ ] **1.7** Implement all repositories (local-only mode)
  - `src/data/repositories/quizRepository.ts`
  - `src/data/repositories/questionRepository.ts`
  - `src/data/repositories/srsRepository.ts`
  - `src/data/repositories/attemptRepository.ts`
  - `src/data/repositories/syncRepository.ts`
- [ ] **1.8** Set up Zustand stores (initial state, no actions)
  - `authStore.ts`, `quizStore.ts`, `quizSessionStore.ts`
  - `feedStore.ts`, `srsStore.ts`, `syncStore.ts`
  - `uiStore.ts`, `analyticsStore.ts`
- [ ] **1.9** Set up CSS design system
  - `src/styles/tokens.css` — all design tokens from `docs/specs/08-ui-design-system.md`
  - `src/styles/reset.css` — CSS reset
  - `src/styles/global.css` — global styles
  - `src/styles/fonts.css` — Inter font import
  - `src/styles/animations.css` — skeleton shimmer keyframe
- [ ] **1.10** Implement basic layout
  - `src/components/layout/Sidebar.tsx` — collapsible rail sidebar
  - `src/components/layout/SidebarItem.tsx` — individual nav item
  - `src/components/layout/ContentLayout.tsx` — main content wrapper
- [ ] **1.11** Set up React Router with all routes
  - Configure routes in `src/App.tsx`
  - Create placeholder pages (just title + layout)

## Gate Criteria

✅ App launches in Tauri window (1200x800)  
✅ Sidebar navigation works between placeholder pages  
✅ SQLite database creates all tables on first launch  
✅ Design tokens render correctly (light mode)  
✅ `pnpm dev` runs without errors
