const CACHE_KEY = 'qizz_translations_cache';

// Load initial cache from localStorage
let translationCache: Record<string, string> = {};
try {
  const cached = localStorage.getItem(CACHE_KEY);
  if (cached) {
    translationCache = JSON.parse(cached);
  }
} catch (e) {
  console.error('Failed to parse translation cache:', e);
}

/**
 * Saves a translated pair into the cache and persists it to localStorage.
 */
function saveToCache(original: string, translated: string, from: string, to: string) {
  const key = `${from}_${to}_${original}`;
  translationCache[key] = translated;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(translationCache));
  } catch (e) {
    console.error('Failed to save translation cache to localStorage:', e);
  }
}

/**
 * Translates a single text string from one language to another using the public Google Translate API.
 * Uses local cache to avoid unnecessary network requests.
 */
export async function translateText(text: string, from = 'auto', to = 'vi'): Promise<string> {
  const cleanText = text?.trim();
  if (!cleanText) return '';

  const cacheKey = `${from}_${to}_${cleanText}`;
  if (translationCache[cacheKey]) {
    return translationCache[cacheKey];
  }

  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t&q=${encodeURIComponent(cleanText)}`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const data = await response.json();
    if (data && data[0]) {
      const translated = data[0].map((x: any) => x[0]).filter(Boolean).join('');
      saveToCache(cleanText, translated, from, to);
      return translated;
    }
    return cleanText;
  } catch (error) {
    console.error('Translation error:', error);
    return cleanText; // Fallback to original text on error
  }
}
