import { doc, getDoc } from 'firebase/firestore';
import { firebaseAuth, firestoreDb, isFirebaseConfigured } from '@/data/firebaseClient';

const DEFAULT_AUTHOR_NAME = 'Người dùng QIZZ';
const authorNameCache = new Map<string, string>();

export function getCachedAuthorName(userId: string): string | undefined {
  return authorNameCache.get(userId);
}

function extractAuthorName(data: Record<string, unknown> | undefined): string {
  if (!data) return DEFAULT_AUTHOR_NAME;
  if (typeof data.display_name === 'string' && data.display_name.trim()) {
    return data.display_name.trim();
  }
  if (typeof data.email === 'string' && data.email.includes('@')) {
    const prefix = data.email.split('@')[0]?.trim();
    if (prefix) return prefix;
  }
  return DEFAULT_AUTHOR_NAME;
}

async function fetchSingleAuthorName(uid: string): Promise<string> {
  try {
    const snap = await getDoc(doc(firestoreDb, 'qizz_profiles', uid));
    const name = snap.exists() ? extractAuthorName(snap.data()) : DEFAULT_AUTHOR_NAME;
    authorNameCache.set(uid, name);
    return name;
  } catch {
    return DEFAULT_AUTHOR_NAME;
  }
}

/**
 * Resolves display names for a list of author user IDs from qizz_profiles with an in-memory cache.
 */
export async function resolveAuthorNames(userIds: string[]): Promise<Record<string, string>> {
  const uniqueIds = Array.from(new Set(userIds.map((id) => id.trim()).filter(Boolean)));
  const result: Record<string, string> = {};
  const missingIds: string[] = [];

  for (const uid of uniqueIds) {
    const cached = authorNameCache.get(uid);
    if (cached) {
      result[uid] = cached;
    } else {
      missingIds.push(uid);
    }
  }

  if (missingIds.length === 0 || !isFirebaseConfigured() || !firebaseAuth.currentUser) {
    return result;
  }

  const fetched = await Promise.all(
    missingIds.map(async (uid) => [uid, await fetchSingleAuthorName(uid)] as const),
  );
  for (const [uid, name] of fetched) {
    result[uid] = name;
  }

  return result;
}
