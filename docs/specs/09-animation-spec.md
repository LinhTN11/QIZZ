# Spec 09 — Animation Specifications

> **Target files:**  
> - `src/styles/animations.css` — CSS keyframe animations  
> - `src/components/layout/PageTransition.tsx`  
> - `src/components/common/ConfettiOverlay.tsx`  
> - `src/components/common/Skeleton.tsx`  
> - `src/components/common/EmptyState.tsx`  
> - All interactive components

## Animation Libraries

| Library | Use Case |
|---------|----------|
| **Framer Motion 12.x** | Page transitions, micro-interactions, physics-based effects |
| **Rive** (`@rive-app/react-webgl2`) | Vector animations (mascot, empty states) |
| **canvas-confetti** | Celebration effect on high scores |
| **CSS @keyframes** | Skeleton shimmer, simple loops |

## Animation Catalog

### 1. Page Transitions
**Component:** `PageTransition.tsx` wrapping React Router outlet
**Library:** Framer Motion `AnimatePresence`

```typescript
const pageVariants = {
  initial: { opacity: 0, x: 20 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -20 },
};

const pageTransition = {
  type: 'tween',
  duration: 0.3,
  ease: [0.4, 0, 0.2, 1],
};
```

### 2. Button Interactions
**Library:** Framer Motion `motion.button`

```typescript
// Press effect
whileTap={{ scale: 0.97 }}
transition={{ type: 'spring', stiffness: 400, damping: 17 }}

// Hover glow
whileHover={{
  scale: 1.02,
  boxShadow: 'var(--shadow-glow-accent)',
  transition: { type: 'spring', stiffness: 300, damping: 20 }
}}
```

### 3. Card Hover
**Library:** Framer Motion `motion.div`

```typescript
whileHover={{
  y: -4,
  boxShadow: 'var(--shadow-lg)',
  transition: { type: 'spring', stiffness: 300, damping: 20 }
}}
```

### 4. Correct Answer Feedback
**Library:** Framer Motion `variants`

```typescript
const correctVariants = {
  initial: { backgroundColor: 'var(--color-surface-card)' },
  correct: {
    backgroundColor: 'var(--color-accent-success)',
    scale: [1, 1.05, 1],
    boxShadow: 'var(--shadow-glow-success)',
    transition: { duration: 0.5 }
  }
};
```

### 5. Wrong Answer Feedback (Shake)
**Library:** Framer Motion `variants`

```typescript
const wrongVariants = {
  initial: { backgroundColor: 'var(--color-surface-card)' },
  wrong: {
    backgroundColor: 'var(--color-accent-error)',
    x: [0, -10, 10, -10, 10, 0],
    boxShadow: 'var(--shadow-glow-error)',
    transition: { duration: 0.5 }
  }
};
```

### 6. Confetti Celebration
**Library:** `canvas-confetti`
**Trigger:** Quiz complete with score > 80%

```typescript
import confetti from 'canvas-confetti';

function fireConfetti() {
  confetti({
    particleCount: 100,
    spread: 70,
    origin: { y: 0.6 },
    colors: ['#6366F1', '#818CF8', '#10B981', '#F59E0B'],
  });
}
```

### 7. Score Counter Animation
**Library:** Framer Motion `useSpring` + `useTransform`

```typescript
const springValue = useSpring(0, { stiffness: 50, damping: 15 });
// Animate springValue from 0 to finalScore
// Display rounded value
```

### 8. Progress Bar
**Library:** Framer Motion `motion.div`

```typescript
<motion.div
  style={{ width: `${percentage}%` }}
  transition={{ type: 'spring', stiffness: 100, damping: 15 }}
  layout
/>
```

### 9. Timer Countdown Ring
**Library:** CSS + SVG `stroke-dashoffset`

- Circular SVG with decreasing `stroke-dashoffset`
- Color transitions: `--color-accent-success` (>50%) → `--color-accent-warning` (20-50%) → `--color-accent-error` (<20%)
- Pulse animation when <10 seconds: `animation: pulse 1s infinite`

### 10. Skeleton Loading
**Library:** CSS `@keyframes`

```css
@keyframes shimmer {
  0% { background-position: -200% 0; }
  100% { background-position: 200% 0; }
}

.skeleton {
  background: linear-gradient(
    90deg,
    var(--color-surface-card) 25%,
    var(--color-surface-hover) 50%,
    var(--color-surface-card) 75%
  );
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
  border-radius: var(--radius-md);
}
```

### 11. Question Entrance
**Library:** Framer Motion

```typescript
const questionEntrance = {
  initial: { opacity: 0, y: 20 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { delay: 0.1, type: 'spring', stiffness: 200, damping: 20 }
  }
};
```

### 12. Empty State Mascot
**Library:** Rive
- Use `.riv` file in `src/assets/rive/`
- Idle loop animation by default
- Wave/hello animation on hover
- States: `idle`, `wave`, `thinking`

## Reduced Motion Support

All animations MUST respect `prefers-reduced-motion: reduce`:
- Replace spring/physics with instant transitions
- Keep opacity fades (0.15s) for usability
- Disable confetti entirely
- Disable Rive animations (show static frame)

```typescript
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const safeTransition = prefersReducedMotion
  ? { duration: 0 }
  : { type: 'spring', stiffness: 400, damping: 17 };
```

## Performance Guidelines

- Use `will-change: transform` on animated elements
- Use `transform` and `opacity` only (GPU-accelerated)
- Avoid animating `width`, `height`, `top`, `left` (layout thrashing)
- Use `layout` prop in Framer Motion for layout animations
- Cap confetti to 100 particles
