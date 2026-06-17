# Spec 08 — UI Design System

> **Target files:**  
> - `src/styles/tokens.css` — Design tokens  
> - `src/styles/reset.css` — CSS reset  
> - `src/styles/global.css` — Global styles  
> - `src/styles/fonts.css` — Font imports  
> - `src/components/layout/` — Layout components  
> - `src/hooks/useTheme.ts` — Theme management

## Design Tokens

All visual values are defined as CSS Custom Properties in `tokens.css`. Components MUST reference these tokens — never use raw values.

### Color Palette

#### Light Mode (`:root`)
| Token | Value | Use |
|-------|-------|-----|
| `--color-bg-primary` | `#FAFBFC` | Page background |
| `--color-bg-secondary` | `#F0F2F5` | Section backgrounds |
| `--color-bg-elevated` | `#FFFFFF` | Cards, modals |
| `--color-surface-card` | `#FFFFFF` | Card surfaces |
| `--color-surface-hover` | `#F5F7FA` | Hover state |
| `--color-surface-active` | `#EEF1F6` | Active/pressed state |
| `--color-text-primary` | `#1A1D23` | Main text |
| `--color-text-secondary` | `#6B7280` | Secondary text |
| `--color-text-tertiary` | `#9CA3AF` | Placeholder, hint text |
| `--color-accent-primary` | `#6366F1` | Primary actions, links |
| `--color-accent-success` | `#10B981` | Correct answers |
| `--color-accent-error` | `#EF4444` | Wrong answers |
| `--color-accent-warning` | `#F59E0B` | Warnings |

#### Dark Mode (`[data-theme="dark"]`)
| Token | Value |
|-------|-------|
| `--color-bg-primary` | `#0F1117` |
| `--color-bg-secondary` | `#1A1D27` |
| `--color-bg-elevated` | `#21242F` |
| `--color-surface-card` | `#1E2130` |
| `--color-surface-hover` | `#262A3A` |
| `--color-text-primary` | `#F0F2F5` |
| `--color-accent-primary` | `#818CF8` |

### Typography

| Token | Value |
|-------|-------|
| `--font-family-sans` | `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif` |
| `--font-family-mono` | `'JetBrains Mono', 'Fira Code', monospace` |
| `--font-size-xs` | `0.75rem` (12px) |
| `--font-size-sm` | `0.875rem` (14px) |
| `--font-size-base` | `1rem` (16px) |
| `--font-size-lg` | `1.125rem` (18px) |
| `--font-size-xl` | `1.25rem` (20px) |
| `--font-size-2xl` | `1.5rem` (24px) |
| `--font-size-3xl` | `2rem` (32px) |
| `--font-size-4xl` | `2.5rem` (40px) |

### Spacing Scale
`--space-1` through `--space-20` (4px to 80px, see full table in tokens.css)

### Border Radius
| Token | Value |
|-------|-------|
| `--radius-sm` | `6px` |
| `--radius-md` | `10px` |
| `--radius-lg` | `16px` |
| `--radius-xl` | `24px` |
| `--radius-full` | `9999px` |

### Shadows
| Token | Description |
|-------|-------------|
| `--shadow-sm` | Subtle elevation |
| `--shadow-md` | Card elevation |
| `--shadow-lg` | Dropdown, popover |
| `--shadow-xl` | Modal elevation |
| `--shadow-glow-accent` | Glow effect for accent elements |
| `--shadow-glow-success` | Green glow for correct answer |
| `--shadow-glow-error` | Red glow for wrong answer |

### Transitions
| Token | Value | Use |
|-------|-------|-----|
| `--transition-fast` | `150ms ease` | Hover states |
| `--transition-base` | `250ms ease` | Most transitions |
| `--transition-slow` | `400ms ease` | Page transitions |
| `--transition-spring` | `500ms cubic-bezier(0.34, 1.56, 0.64, 1)` | Bouncy effects |

### Z-Index Scale
`--z-base(0)` → `--z-dropdown(100)` → `--z-sticky(200)` → `--z-overlay(300)` → `--z-modal(400)` → `--z-toast(500)` → `--z-tooltip(600)`

## Theme System

### Theme Detection
```typescript
// src/hooks/useTheme.ts
function useTheme(): {
  theme: 'light' | 'dark' | 'system';
  resolvedTheme: 'light' | 'dark';  // actual applied theme
  setTheme: (theme: 'light' | 'dark' | 'system') => void;
}
```

### Implementation
1. Default: `system` (follows OS preference via `prefers-color-scheme`)
2. User can override to `light` or `dark` via Settings
3. Preference stored in `uiStore` (persisted via Zustand `persist`)
4. Applied by setting `data-theme` attribute on `<html>` element

## Font Loading

```css
/* src/styles/fonts.css */
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
```

Fallback: System font stack for instant rendering.

## Layout: Sidebar + Content

### Sidebar Component

```
┌──────┬────────────────────────────────────────────┐
│ RAIL │              CONTENT AREA                  │
│ 72px │                                            │
│      │                                            │
│ 🏠   │                                            │
│ 📝   │       (Dynamic page content)               │
│ 🔍   │                                            │
│ 📊   │                                            │
│ ⚙️   │                                            │
│      │                                            │
│ 👤   │                                            │
└──────┴────────────────────────────────────────────┘
```

### Sidebar Behavior
- **Collapsed (default):** 72px wide, icon-only
- **Expanded:** 260px wide, icon + text labels
- **Toggle:** Click hamburger icon or hover (with delay)
- **Animation:** Smooth width transition with `--transition-base`
- **Active indicator:** Left border accent color on active item

### Sidebar Items
| Icon | Label | Route | Badge |
|------|-------|-------|-------|
| 🏠 | Dashboard | `/dashboard` | — |
| 📝 | My Quizzes | `/quizzes` | — |
| 🔍 | Explore | `/explore` | — |
| 📊 | Statistics | `/statistics` | — |
| ⚙️ | Settings | `/settings` | — |
| 👤 | Profile | (bottom) | — |
| 🧠 | Review | `/review` | Due card count |

### ContentLayout Component
```typescript
interface ContentLayoutProps {
  children: React.ReactNode;
  title?: string;        // page title in header
  showBackButton?: boolean;
}
```

## CSS Reset

Use a minimal reset in `src/styles/reset.css`:
- `box-sizing: border-box` on all elements
- Remove default margins/padding
- Set `font-family` to `--font-family-sans`
- Smooth scrolling
- `-webkit-font-smoothing: antialiased`

## Accessibility CSS

```css
/* Focus visible ring */
:focus-visible {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}

/* Reduced motion */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}

/* High contrast */
@media (prefers-contrast: more) {
  :root {
    --color-text-primary: #000000;
    --color-text-secondary: #333333;
    --color-accent-primary: #4338CA;
  }
}
```
