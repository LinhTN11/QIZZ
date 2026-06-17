# Phase 5 — Polish, Animation & QA

> **Estimated effort:** ~15% of total  
> **Prerequisites:** Phase 4 complete  
> **Specs to read:** `09-animation-spec.md`, `10-i18n-a11y-analytics.md`

## Checklist

- [ ] **5.1** Page transitions (`PageTransition.tsx`)
  - Wrap React Router outlet with `AnimatePresence`
  - Fade + slide transitions between routes
- [ ] **5.2** Micro-interactions on all interactive elements
  - Button: `whileTap={{ scale: 0.97 }}`, hover glow
  - Card: `whileHover={{ y: -4 }}`, shadow elevation
  - Input: focus ring animation
- [ ] **5.3** Quiz answer feedback animations
  - Correct: green glow + scale pulse
  - Wrong: red glow + shake
  - Score: spring counter from 0 to final
- [ ] **5.4** Build `ConfettiOverlay.tsx`
  - Trigger on quiz score > 80%
  - Use `canvas-confetti` library
- [ ] **5.5** Build `Skeleton.tsx` loading component
  - Shimmer animation CSS keyframes
  - Variants for card, text, avatar
- [ ] **5.6** Build `EmptyState.tsx` with Rive mascot
  - Create or source .riv file
  - Idle loop + wave on hover
- [ ] **5.7** Timer countdown ring animation
  - SVG circular progress
  - Color transition (green → yellow → red)
  - Pulse when <10s
- [ ] **5.8** Implement i18n
  - Set up i18next config
  - Create `vi.json` and `en.json` with all translation keys
  - Wrap all user-visible strings in `t()`
- [ ] **5.9** Build `LanguageSelector.tsx`
  - Dropdown with flag icons
  - Persist selection in `uiStore`
- [ ] **5.10** Implement accessibility
  - `SkipLink.tsx` at top of app
  - `LiveRegion.tsx` for dynamic announcements
  - ARIA labels on all interactive elements
  - Keyboard shortcuts (1-4 for answers, Enter for submit)
  - Test with screen reader
- [ ] **5.11** Build `ThemeToggle.tsx`
  - Light / Dark / System toggle
  - Smooth transition animation
  - Persist in `uiStore`
- [ ] **5.12** Build `StatisticsPage.tsx`
  - Total quizzes created/taken
  - Average score over time (line chart)
  - SRS card state distribution (pie chart)
  - Study streak calendar
- [ ] **5.13** Build `SettingsPage.tsx`
  - Theme selector
  - Language selector
  - Default requeue strategy
  - Import/Export section
  - Account section (display name, sign out)
  - Analytics opt-in toggle
- [ ] **5.14** Implement analytics engine
  - Track all events from spec
  - Store in SQLite
  - Optional cloud upload
- [ ] **5.15** Performance optimization
  - Lazy load pages with `React.lazy`
  - Virtualize long lists (>50 items)
  - Profile with React DevTools
  - Ensure 60fps animations
- [ ] **5.16** Write unit tests
  - `fsrsEngine.test.ts` (target 95%)
  - `requeueEngine.test.ts` (target 90%)
  - `scoringEngine.test.ts` (target 95%)
  - `syncEngine.test.ts` (target 85%)
  - `exportEngine.test.ts` (target 90%)
- [ ] **5.17** Write E2E tests
  - `authFlow.spec.ts` — login/logout
  - `quizSession.spec.ts` — full quiz flow
- [ ] **5.18** Configure Tauri auto-updater
  - Set up update endpoint
  - Configure `tauri-plugin-updater`
- [ ] **5.19** Build production bundle
  - `pnpm tauri build`
  - Test .exe installer on clean Windows machine

## Gate Criteria

✅ All animations smooth at 60fps  
✅ a11y audit passes (keyboard nav, screen reader, contrast)  
✅ i18n complete for Vietnamese and English  
✅ All unit tests pass with coverage targets met  
✅ E2E tests pass  
✅ Production .exe builds and installs cleanly  
✅ Auto-updater checks for updates on launch
