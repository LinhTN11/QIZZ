# Spec 10 — Internationalization, Accessibility & Analytics

> **Target files:**  
> - `src/locales/index.ts`, `src/locales/vi.json`, `src/locales/en.json`  
> - `src/components/a11y/SkipLink.tsx`, `src/components/a11y/LiveRegion.tsx`  
> - `src/engines/analyticsEngine.ts`, `src/stores/analyticsStore.ts`

## Internationalization (i18n)

### Setup

Use `i18next` + `react-i18next`.

```typescript
// src/locales/index.ts
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import vi from './vi.json';
import en from './en.json';

i18n.use(initReactI18next).init({
  resources: {
    vi: { translation: vi },
    en: { translation: en },
  },
  lng: 'vi',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export default i18n;
```

### Key Convention
`screen.section.element`

### Sample Translation Keys (Vietnamese)
```json
{
  "app.name": "QIZZ",
  "dashboard.greeting": "Chào mừng trở lại, {{name}}!",
  "dashboard.due_cards": "{{count}} thẻ cần ôn tập",
  "dashboard.recent_quizzes": "Bài tập gần đây",
  "dashboard.no_quizzes": "Bạn chưa có bài tập nào",
  "quiz.create": "Tạo bài tập mới",
  "quiz.edit": "Chỉnh sửa",
  "quiz.delete": "Xóa",
  "quiz.start": "Bắt đầu làm bài",
  "quiz.timer.remaining": "Còn lại: {{time}}",
  "quiz.result.score": "Điểm số: {{score}}%",
  "quiz.result.correct": "Đúng: {{count}}/{{total}}",
  "quiz.result.time": "Thời gian: {{time}}",
  "quiz.result.retry": "Làm lại",
  "quiz.question.single": "Chọn một đáp án",
  "quiz.question.multiple": "Chọn tất cả đáp án đúng",
  "quiz.question.fill": "Điền vào chỗ trống",
  "quiz.question.open": "Câu hỏi mở",
  "srs.review_now": "Ôn tập ngay",
  "srs.rating.again": "Quên",
  "srs.rating.hard": "Khó",
  "srs.rating.good": "Tốt",
  "srs.rating.easy": "Dễ",
  "explore.search": "Tìm kiếm bài tập...",
  "explore.enter_code": "Nhập mã chia sẻ",
  "explore.no_results": "Không tìm thấy kết quả",
  "settings.theme": "Giao diện",
  "settings.theme.light": "Sáng",
  "settings.theme.dark": "Tối",
  "settings.theme.system": "Theo hệ thống",
  "settings.language": "Ngôn ngữ",
  "settings.requeue": "Chiến lược ôn lại câu sai",
  "common.save": "Lưu",
  "common.cancel": "Hủy",
  "common.delete": "Xóa",
  "common.loading": "Đang tải...",
  "common.error": "Đã xảy ra lỗi",
  "common.retry": "Thử lại",
  "common.share": "Chia sẻ",
  "common.export": "Xuất",
  "common.import": "Nhập"
}
```

### Usage in Components
```tsx
import { useTranslation } from 'react-i18next';

function Dashboard() {
  const { t } = useTranslation();
  return <h1>{t('dashboard.greeting', { name: user.display_name })}</h1>;
}
```

## Accessibility (a11y)

### Requirements

| Requirement | Implementation |
|-------------|----------------|
| Keyboard navigation | All interactive elements focusable via `Tab`. `Enter`/`Space` to activate. `Escape` to close modals. |
| Screen reader | ARIA labels on all buttons/inputs. `role="alert"` for timer warnings. `aria-live="polite"` for score updates. |
| Focus management | Auto-focus first option on new question. Return focus to trigger on modal close. `focus-visible` styling. |
| High contrast | `prefers-contrast: more` media query support. Min 4.5:1 contrast ratio. |
| Reduced motion | `prefers-reduced-motion: reduce` disables physics animations, keeps opacity. |
| Font scaling | All sizes in `rem`. Layout doesn't break at 200% zoom. |

### SkipLink Component
```tsx
// src/components/a11y/SkipLink.tsx
// Rendered at top of app, visible only on focus
// Links to #main-content
<a href="#main-content" className="skip-link">
  {t('a11y.skip_to_content')}
</a>
```

### LiveRegion Component
```tsx
// src/components/a11y/LiveRegion.tsx
// Wrapper for dynamic content that should be announced
interface LiveRegionProps {
  message: string;
  politeness?: 'polite' | 'assertive';
}
```

### Keyboard Shortcuts
```typescript
// src/hooks/useKeyboardShortcuts.ts
const shortcuts = {
  'ctrl+n': 'Create new quiz',
  '1-4': 'Select answer option (during quiz)',
  'Enter': 'Submit answer / Next question',
  'Escape': 'Pause quiz / Close modal',
  'ctrl+s': 'Save current quiz',
};
```

## Analytics & Telemetry

### Privacy Policy
- **Local-first:** All analytics stored locally in SQLite
- **Opt-in cloud:** User can enable anonymous telemetry upload in Settings
- **No PII:** Never track email, name, or quiz content

### Events to Track

| Event | Properties |
|-------|------------|
| `app_launched` | `{ platform, app_version, theme }` |
| `quiz_created` | `{ question_count, question_types[], timer_mode }` |
| `quiz_started` | `{ question_count, timer_mode, requeue_strategy }` |
| `quiz_completed` | `{ score, time_spent_seconds, correct_count, total_count }` |
| `quiz_abandoned` | `{ progress_percent, time_spent_seconds }` |
| `srs_review_started` | `{ due_count }` |
| `srs_review_completed` | `{ reviewed_count, avg_rating }` |
| `share_code_generated` | `{}` |
| `share_code_redeemed` | `{}` |
| `feed_scrolled` | `{ depth }` |
| `search_performed` | `{ query_length, result_count }` |
| `theme_changed` | `{ theme }` |
| `language_changed` | `{ language }` |

### Analytics Engine
```typescript
// src/engines/analyticsEngine.ts
interface AnalyticsEngine {
  track(event: string, properties?: Record<string, unknown>): void;
  flush(): Promise<void>;  // batch upload to cloud (opt-in)
}
```

### Storage
- SQLite table: `analytics_events (id, event_name, properties JSON, session_id, timestamp)`
- Batch upload: Weekly if opt-in enabled
