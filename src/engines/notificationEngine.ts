import { srsRepository } from '@/data/repositories/srsRepository';

let lastNotificationTime = 0;
const NOTIFICATION_COOLDOWN_MS = 1000 * 60 * 15; // 15 minutes cooldown

export async function checkAndNotifyDueCards(userId: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return;
  }

  // Check cooldown to avoid spamming the user
  const now = Date.now();
  if (now - lastNotificationTime < NOTIFICATION_COOLDOWN_MS) {
    return;
  }

  if (Notification.permission === 'default') {
    try {
      await Notification.requestPermission();
    } catch (err) {
      console.warn('Notification permission request failed/rejected:', err);
    }
  }

  if (Notification.permission !== 'granted') {
    return;
  }

  try {
    const nowIso = new Date().toISOString();
    const dueCards = await srsRepository.listDue(userId, nowIso);
    
    if (dueCards.length > 0) {
      lastNotificationTime = now;
      
      const n = new Notification('QIZZ Review Due', {
        body: `You have ${dueCards.length} review card${dueCards.length > 1 ? 's' : ''} waiting for you. Keep up the streak!`,
        tag: 'qizz-srs-due',
      });

      n.onclick = () => {
        window.focus();
        // Redirect to review page if possible, or just focus
        window.location.hash = '#/review';
      };
    }
  } catch (err) {
    console.error('Failed to check and notify due cards:', err);
  }
}
