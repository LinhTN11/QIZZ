# QIZZ — System Architecture

## Layered Architecture

The application follows a strict layered architecture with unidirectional dependencies.

```
┌─────────────────────────────────────────────────────────┐
│                 PRESENTATION LAYER                      │
│  React Components (Pages, Widgets, Modals)              │
│  Animation Drivers (Framer Motion, Rive)                │
│  Theme Engine (CSS Custom Properties)                   │
├─────────────────────────────────────────────────────────┤
│                 APPLICATION LAYER                       │
│  Zustand Stores (Auth, Quiz, SRS, UI, Feed, Sync)       │
│  React Router 7 (Navigation)                            │
│  i18next (Localization)                                 │
├─────────────────────────────────────────────────────────┤
│                   DOMAIN LAYER                          │
│  Quiz Engine (Timer, Scoring, Flow)                     │
│  FSRS Engine (Scheduling, Re-queue)                     │
│  Sync Engine (Conflict Resolution)                      │
│  Search Engine, Share Engine, Export Engine              │
├─────────────────────────────────────────────────────────┤
│                    DATA LAYER                           │
│  SQLite (tauri-plugin-sql) — Local offline storage      │
│  Secure KV Store (tauri-plugin-store) — Tokens          │
│  Supabase Client (REST + Realtime) — Cloud              │
│  Repositories (quizRepo, srsRepo, syncRepo, etc.)       │
├─────────────────────────────────────────────────────────┤
│                   NATIVE LAYER (Rust)                   │
│  Tauri IPC Commands                                     │
│  Local Notifications (tauri-plugin-notification)        │
│  Auto-Updater (tauri-plugin-updater)                    │
└─────────────────────────────────────────────────────────┘
```

## Dependency Rules (NON-NEGOTIABLE)

| From | Can Import | CANNOT Import |
|------|-----------|---------------|
| Presentation (`components/`, `pages/`) | `stores/` (via hooks), `types/`, `styles/`, `hooks/`, `utils/` | `engines/`, `data/`, `src-tauri/` |
| Application (`stores/`) | `engines/`, `types/`, `utils/` | `components/`, `pages/`, `data/` (except through engines) |
| Domain (`engines/`) | `data/repositories/`, `types/`, `utils/` | `stores/`, `components/`, `pages/` |
| Data (`data/`) | `types/`, `utils/`, Tauri plugin APIs | `engines/`, `stores/`, `components/` |

## Data Flow

### Write Flow (User creates/edits quiz)
```
Component → Store Action → Engine Logic → Repository → Local SQLite
                                                      → Sync Queue
                                                      → (Online?) Supabase
```

### Read Flow (User views quiz list)
```
Component → Store Selector → (cached state from last fetch)
                            → Repository.fetch() → Local SQLite (primary)
                            → (Online?) Supabase (sync/refresh)
```

### Offline/Online Hybrid
```
┌─────────────────────────────────────────────┐
│            OFFLINE-CAPABLE                  │
│  Quiz Sets (owned), Questions, Answers      │
│  SRS Cards, Quiz Attempts                   │
│  ── stored in LOCAL SQLite ──               │
├─────────────────────────────────────────────┤
│            ONLINE-ONLY                      │
│  Public Feed, Global Search                 │
│  Authentication (Google OAuth)              │
│  Share Code Redemption                      │
│  ── requires Supabase connection ──         │
├─────────────────────────────────────────────┤
│            SYNC LAYER                       │
│  Queue-based sync + field-level merge       │
│  ── bridges offline ↔ online ──             │
└─────────────────────────────────────────────┘
```

## Module Map

| Module | Directory | Responsibility |
|--------|-----------|----------------|
| **AuthStore** | `src/stores/authStore.ts` | Google OAuth, session, user profile |
| **QuizStore** | `src/stores/quizStore.ts` | Quiz CRUD operations |
| **QuizSessionStore** | `src/stores/quizSessionStore.ts` | Active quiz session state machine |
| **FeedStore** | `src/stores/feedStore.ts` | Public feed + realtime subscriptions |
| **SRSStore** | `src/stores/srsStore.ts` | SRS card management |
| **SyncStore** | `src/stores/syncStore.ts` | Sync queue status |
| **UIStore** | `src/stores/uiStore.ts` | Theme, sidebar, modals, language |
| **AnalyticsStore** | `src/stores/analyticsStore.ts` | Telemetry events |
| **QuizEngine** | `src/engines/scoringEngine.ts` | Quiz scoring logic |
| **TimerEngine** | `src/engines/timerEngine.ts` | Timer management |
| **FSRSEngine** | `src/engines/fsrsEngine.ts` | FSRS algorithm wrapper |
| **RequeueEngine** | `src/engines/requeueEngine.ts` | In-session re-queue strategies |
| **SyncEngine** | `src/engines/syncEngine.ts` | Offline/online sync logic |
| **SearchEngine** | `src/engines/searchEngine.ts` | Search queries |
| **ShareEngine** | `src/engines/shareEngine.ts` | Share code generation/redemption |
| **ExportEngine** | `src/engines/exportEngine.ts` | Export/Import logic |
| **NotificationEngine** | `src/engines/notificationEngine.ts` | Review reminders |
| **AnalyticsEngine** | `src/engines/analyticsEngine.ts` | Telemetry logic |

## Screen Flow

```
Splash → Auth Check → Login (if needed) → Dashboard
                                           ├── My Quizzes → Create/Edit → Question Editor
                                           │              → Quiz Detail → Quiz Session → Results
                                           ├── Explore (Feed + Search) → Quiz Detail
                                           │                           → Redeem Share Code
                                           ├── SRS Review → Quiz Session (review mode)
                                           ├── Statistics
                                           └── Settings
```
