# QIZZ — AI Agent Entry Point

> **Read this file FIRST before writing any code.**

## Project Overview

QIZZ is a premium native desktop quiz/flashcard application built with:
- **Tauri 2.x** (Rust backend + WebView frontend)
- **React 19 + TypeScript 5.x** (UI framework)
- **Vite 6.x** (bundler)
- **Supabase** (PostgreSQL cloud DB + Auth + Realtime)
- **SQLite** (local offline storage via `tauri-plugin-sql`)
- **FSRS** (Free Spaced Repetition Scheduler algorithm)

## How to Use This Repository

### 📁 Spec Documents (Read Before Coding)

All specifications are in `docs/`. Read them in order:

| Order | File | What It Covers |
|-------|------|----------------|
| 0 | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System architecture, layer rules, module dependencies |
| 0 | [docs/CODING_RULES.md](docs/CODING_RULES.md) | Anti-AI-slop constraints, naming conventions, import rules |
| 1 | [docs/specs/01-data-models.md](docs/specs/01-data-models.md) | All TypeScript interfaces (SINGLE SOURCE OF TRUTH) |
| 2 | [docs/specs/02-database-schema.md](docs/specs/02-database-schema.md) | PostgreSQL + SQLite schemas, RLS policies |
| 3 | [docs/specs/03-auth-security.md](docs/specs/03-auth-security.md) | Google OAuth flow, token management, security |
| 4 | [docs/specs/04-quiz-engine.md](docs/specs/04-quiz-engine.md) | Quiz state machine, timer, scoring logic |
| 5 | [docs/specs/05-fsrs-requeue.md](docs/specs/05-fsrs-requeue.md) | FSRS algorithm, re-queue strategies, notifications |
| 6 | [docs/specs/06-sync-engine.md](docs/specs/06-sync-engine.md) | Offline/online sync, conflict resolution |
| 7 | [docs/specs/07-feed-search-social.md](docs/specs/07-feed-search-social.md) | Public feed, global search, share codes |
| 8 | [docs/specs/08-ui-design-system.md](docs/specs/08-ui-design-system.md) | Design tokens, theme, layout, navigation |
| 9 | [docs/specs/09-animation-spec.md](docs/specs/09-animation-spec.md) | All animation configurations |
| 10 | [docs/specs/10-i18n-a11y-analytics.md](docs/specs/10-i18n-a11y-analytics.md) | Internationalization, accessibility, telemetry |
| 11 | [docs/specs/11-export-import.md](docs/specs/11-export-import.md) | Export/Import system (JSON/CSV) |

### 🔨 Implementation Phases (Follow in Order)

Each phase builds on the previous. **Do NOT skip phases.**

| Phase | File | Focus |
|-------|------|-------|
| 1 | [docs/phases/phase-1-foundation.md](docs/phases/phase-1-foundation.md) | Data models, local DB, state, basic layout |
| 2 | [docs/phases/phase-2-auth-sync.md](docs/phases/phase-2-auth-sync.md) | Auth, cloud DB, sync engine |
| 3 | [docs/phases/phase-3-quiz-engine.md](docs/phases/phase-3-quiz-engine.md) | Quiz CRUD, session, timer, scoring |
| 4 | [docs/phases/phase-4-cognitive-social.md](docs/phases/phase-4-cognitive-social.md) | FSRS, re-queue, feed, search, share |
| 5 | [docs/phases/phase-5-polish.md](docs/phases/phase-5-polish.md) | Animations, i18n, a11y, testing |

### 📂 Source Code Structure

```
src/
├── types/          # TypeScript type definitions (models.ts is source of truth)
├── stores/         # Zustand state management (one store per domain)
├── engines/        # Pure domain logic (framework-agnostic, no React imports)
├── data/           # Data access layer (Supabase client, SQLite, repositories)
├── pages/          # Route-level page components
├── components/     # Reusable UI components (layout, quiz, srs, feed, common, a11y)
├── hooks/          # Custom React hooks
├── styles/         # CSS design tokens, reset, global styles
├── locales/        # i18n translation files (vi.json, en.json)
├── utils/          # Pure utility functions
└── assets/         # Static assets (Rive animations, images)

src-tauri/          # Rust backend (Tauri commands, SQLite migrations)
supabase/           # Cloud DB migrations, edge functions, RLS policies
tests/              # Unit tests (engines) + E2E tests (Playwright)
```

### ⚠️ Critical Rules

1. **Layer Dependencies (STRICT):**
   - `components/` → `stores/` (via hooks) → `engines/` → `data/` → `src-tauri/`
   - **NO reverse imports. NO circular imports.**

2. **Single Source of Truth:**
   - Data models: `src/types/models.ts`
   - Design tokens: `src/styles/tokens.css`
   - Translations: `src/locales/*.json`

3. **Before coding any file**, read:
   - The relevant spec in `docs/specs/`
   - The current phase in `docs/phases/`
   - `docs/CODING_RULES.md`

## Tech Stack Versions (Pin These)

```json
{
  "tauri": "^2.2",
  "react": "^19.0",
  "react-dom": "^19.0",
  "typescript": "^5.7",
  "vite": "^6.0",
  "@vitejs/plugin-react": "^4.4",
  "zustand": "^5.0",
  "framer-motion": "^12.0",
  "@rive-app/react-webgl2": "^4.15",
  "react-router": "^7.0",
  "i18next": "^24.0",
  "react-i18next": "^15.0",
  "@supabase/supabase-js": "^2.48",
  "date-fns": "^4.0",
  "uuid": "^11.0",
  "zod": "^3.24",
  "ts-fsrs": "^4.0",
  "canvas-confetti": "^1.9"
}
```
