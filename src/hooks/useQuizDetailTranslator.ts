import { useState, useEffect, useCallback } from 'react';
import { translateText } from '@/utils/translation';

export type TranslationMode = 'off' | 'bilingual' | 'translated';

const MODE_STORAGE_KEY = 'qizz_translation_mode';

function getSavedTranslationMode(): TranslationMode {
  try {
    const saved = localStorage.getItem(MODE_STORAGE_KEY);
    if (saved === 'bilingual' || saved === 'translated' || saved === 'off') {
      return saved;
    }
  } catch (e) {
    console.error('Failed to read translation mode from localStorage:', e);
  }
  return 'off';
}

export function useQuizDetailTranslator(
  title: string,
  description: string | null,
  questions: { id: string; question_text: string }[]
) {
  const [mode, setModeState] = useState<TranslationMode>(getSavedTranslationMode);
  const [translatedMap, setTranslatedMap] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);

  const setMode = useCallback((newMode: TranslationMode) => {
    setModeState(newMode);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, newMode);
    } catch (e) {
      console.error('Failed to save translation mode to localStorage:', e);
    }
  }, []);

  // Listen to external change in localStorage (sync modes across pages)
  useEffect(() => {
    const handleStorageChange = () => {
      const current = getSavedTranslationMode();
      setModeState(current);
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const questionsKey = questions
    .map((q) => `${q.id}:${q.question_text}`)
    .join('\u0001');

  useEffect(() => {
    if (mode === 'off') return;

    let isMounted = true;
    const textsToTranslate = new Set<string>();

    if (title) textsToTranslate.add(title.trim());
    if (description) textsToTranslate.add(description.trim());
    if (questionsKey) {
      for (const item of questionsKey.split('\u0001')) {
        const sepIdx = item.indexOf(':');
        const text = sepIdx >= 0 ? item.slice(sepIdx + 1) : '';
        if (text.trim()) {
          textsToTranslate.add(text.trim());
        }
      }
    }

    const textList = Array.from(textsToTranslate);
    if (textList.length === 0) return;

    const translateAll = async () => {
      setIsLoading(true);
      try {
        const results = await Promise.all(
          textList.map(async (text) => {
            const translated = await translateText(text, 'auto', 'vi');
            return { original: text, translated };
          })
        );

        if (isMounted) {
          const newTranslations: Record<string, string> = {};
          results.forEach((res) => {
            newTranslations[res.original] = res.translated;
          });
          setTranslatedMap((prev) => ({ ...prev, ...newTranslations }));
        }
      } catch (err) {
        console.error('Error translating quiz details:', err);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void translateAll();

    return () => {
      isMounted = false;
    };
  }, [title, description, questionsKey, mode]);

  const getTranslationOnly = useCallback(
    (original: string | null | undefined): string => {
      if (!original) return '';
      const trimmed = original.trim();
      return translatedMap[trimmed] || '';
    },
    [translatedMap]
  );

  return {
    mode,
    setMode,
    getTranslationOnly,
    isLoading,
  };
}
