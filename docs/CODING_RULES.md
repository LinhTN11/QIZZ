# QIZZ — Coding Rules & Anti-AI-Slop Constraints

> These rules are mandatory. Violating them creates unmaintainable code.

## File & Function Limits

| Rule | Limit |
|------|-------|
| Max file length | **300 lines** — split into sub-modules if exceeded |
| Max function length | **50 lines** — extract helper functions |
| Max component props | **10 props** — create sub-components or use composition |
| Max store actions | **15 actions per store** — split into sub-stores |

## TypeScript Rules

- **NO `any` type.** Use `unknown` + type guards, or proper generics.
- **Strict mode enabled:** `"strict": true, "strictNullChecks": true` in tsconfig.
- **Use Zod** for runtime validation of external data (API responses, file imports).
- **Use branded types** for IDs where confusion is possible.

## Styling Rules

- **NO inline styles.** Use CSS Modules (`.module.css`) or design tokens only.
- **NO utility CSS frameworks** (Tailwind, etc.). Use CSS Custom Properties from `tokens.css`.
- **All sizes in `rem`** for accessibility (font scaling).
- **All colors from tokens.** Never use raw hex/rgb in components.

## Import Rules (Layer Enforcement)

```typescript
// ✅ CORRECT: Layer-respecting imports
// Component → Store (via hook)
import { useQuizStore } from '@/stores/quizStore';

// Store → Engine
import { reviewCard } from '@/engines/fsrsEngine';

// Engine → Repository
import { srsRepository } from '@/data/repositories/srsRepository';

// ❌ FORBIDDEN: Layer violation
// Component directly accessing repository
import { srsRepository } from '@/data/repositories/srsRepository'; // IN A COMPONENT FILE

// Engine importing React component
import { Button } from '@/components/common/Button'; // IN AN ENGINE FILE

// Store importing another store
import { useAuthStore } from '@/stores/authStore'; // IN ANOTHER STORE
// (Use store.getState() if cross-store access is truly needed)
```

## State Management Rules

1. **One store per domain.** Do not create stores for individual components.
2. **Stores are thin.** Business logic lives in `engines/`, not in store actions.
3. **No store subscriptions in engines.** Engines are pure functions; stores call engines.
4. **Zustand middleware:** `devtools` (dev only) + `persist` (for `uiStore` theme/lang only).
5. **No derived state in stores.** Use `useMemo` in components for computed values.

## Naming Conventions

| Entity | Convention | Example |
|--------|-----------|----------|
| Files (non-component) | camelCase | `quizStore.ts`, `fsrsEngine.ts` |
| Component files | PascalCase | `QuizCard.tsx`, `TimerDisplay.tsx` |
| CSS Modules | camelCase | `quizCard.module.css` |
| Types/Interfaces | PascalCase | `QuizSet`, `SRSCard` |
| Enums | PascalCase + UPPER_SNAKE values | `QuizVisibility.PUBLIC` |
| Constants | UPPER_SNAKE_CASE | `MAX_SHARE_CODE_LENGTH` |
| Functions | camelCase | `reviewCard()`, `getDueCards()` |
| Event handlers | `handle` prefix | `handleSubmitAnswer` |
| Boolean props/vars | `is`/`has`/`should` prefix | `isLoading`, `hasTimer` |
| Custom hooks | `use` prefix | `useTimer`, `useDebounce` |

## Component Rules

1. **One component per file.** Exception: small, tightly-coupled sub-components.
2. **Props interface defined above component.** Named `{ComponentName}Props`.
3. **Use React.memo** for list item components (QuizCard, AnswerOption).
4. **No business logic in components.** Delegate to store actions or hooks.
5. **Accessibility:** Every interactive element needs `aria-label` or visible label.

## Git Commit Convention

```
feat(quiz): add timer countdown display
fix(srs): correct FSRS stability calculation
chore(deps): update framer-motion to 12.1
docs(spec): add animation timing details
test(engine): add scoring edge case tests
```

## Error Handling

- **Engines** return `Result<T, Error>` pattern (success/failure objects).
- **Stores** catch errors and set `error` state for UI display.
- **Components** display user-friendly error messages via Toast component.
- **Never swallow errors silently.** Always log or display.

## Performance Rules

- **Virtualize long lists** (> 50 items) using `react-window` or similar.
- **Lazy load pages** with `React.lazy()` + `Suspense`.
- **Debounce search** input (300ms).
- **Throttle scroll events** (100ms).
- **No re-renders on unrelated state changes.** Use Zustand selectors.
