import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ThemePreference = 'light' | 'dark' | 'system';
export type LanguagePreference = 'en' | 'vi';

interface UIState {
  theme: ThemePreference;
  language: LanguagePreference;
  isSidebarExpanded: boolean;
  setTheme: (theme: ThemePreference) => void;
  setLanguage: (language: LanguagePreference) => void;
  setSidebarExpanded: (isSidebarExpanded: boolean) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      theme: 'system',
      language: 'en',
      isSidebarExpanded: false,
      setTheme: (theme) => set({ theme }),
      setLanguage: (language) => set({ language }),
      setSidebarExpanded: (isSidebarExpanded) => set({ isSidebarExpanded }),
    }),
    {
      name: 'qizz-ui',
      partialize: (state) => ({
        theme: state.theme,
        language: state.language,
      }),
    },
  ),
);
