import { useState, useEffect, useCallback } from 'react';
import { translateText } from '@/utils/translation';

export type TranslationMode = 'off' | 'bilingual' | 'translated';

const MODE_STORAGE_KEY = 'qizz_translation_mode';

// Helper to get initial mode from localStorage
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

export function useQuestionTranslator(
  questionText: string,
  explanation: string | null,
  options: { id: string; option_text: string }[]
) {
  const [mode, setModeState] = useState<TranslationMode>(getSavedTranslationMode);
  const [translatedMap, setTranslatedMap] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);

  // Persistence setter
  const setMode = useCallback((newMode: TranslationMode) => {
    setModeState(newMode);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, newMode);
    } catch (e) {
      console.error('Failed to save translation mode to localStorage:', e);
    }
  }, []);

  useEffect(() => {
    if (mode === 'off') {
      return;
    }

    let isMounted = true;
    const textsToTranslate = new Set<string>();

    if (questionText) textsToTranslate.add(questionText.trim());
    if (explanation) textsToTranslate.add(explanation.trim());
    options.forEach((opt) => {
      if (opt.option_text) {
        textsToTranslate.add(opt.option_text.trim());
      }
    });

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
        console.error('Error batch translating:', err);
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
  }, [questionText, explanation, options, mode]);

  /**
   * Helper function to get translated text based on current translation mode.
   * If translation is not ready, falls back to original text.
   */
  const getTranslated = useCallback(
    (original: string | null | undefined): string => {
      if (!original) return '';
      const trimmed = original.trim();
      const translated = translatedMap[trimmed];

      if (mode === 'off' || !translated) {
        return original;
      }

      return translated;
    },
    [translatedMap, mode]
  );

  /**
   * Specifically returns only the translation or empty string if not translated.
   */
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
    getTranslated,
    getTranslationOnly,
    isLoading,
  };
}
