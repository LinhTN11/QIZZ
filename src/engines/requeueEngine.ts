import { RequeueStrategy } from '@/types/models';

export function getRequeuePosition(
  strategy: RequeueStrategy,
  currentIndex: number,
  queueLength: number,
  consecutiveWrongCount: number
): number {
  if (strategy === RequeueStrategy.END_OF_SESSION) {
    return queueLength; // Appends at the end
  }
  if (strategy === RequeueStrategy.INTERLEAVED) {
    // Slot calculation: nextSlot = currentIndex + 4 - (currentIndex % 4)
    const targetIndex = currentIndex + 4 - (currentIndex % 4);
    return Math.min(queueLength, Math.max(currentIndex + 1, targetIndex));
  }
  // AGGRESSIVE (default)
  // gap = max(1, 5 - consecutiveWrongCount * 2)
  const gap = Math.max(1, 5 - consecutiveWrongCount * 2);
  return Math.min(queueLength, currentIndex + 1 + gap);
}
