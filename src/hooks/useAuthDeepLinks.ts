import { useEffect } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrent, onOpenUrl, register } from '@tauri-apps/plugin-deep-link';
import { useAuthStore } from '@/stores/authStore';

const AUTH_SCHEME = 'qizz';

export function useAuthDeepLinks(): void {
  const handleAuthCallbackUrl = useAuthStore((state) => state.handleAuthCallbackUrl);

  useEffect(() => {
    if (!isTauri()) {
      return undefined;
    }

    let cleanup: (() => void) | undefined;

    const initializeDeepLinks = async () => {
      try {
        await register(AUTH_SCHEME);
      } catch {
        // Desktop protocols can already be registered by the bundle metadata.
      }

      const currentUrls = await getCurrent();
      const currentUrl = currentUrls?.find((url) => url.startsWith(`${AUTH_SCHEME}://`));

      if (currentUrl) {
        await handleAuthCallbackUrl(currentUrl);
      }

      cleanup = await onOpenUrl((urls) => {
        const authUrl = urls.find((url) => url.startsWith(`${AUTH_SCHEME}://`));

        if (authUrl) {
          void handleAuthCallbackUrl(authUrl);
        }
      });
    };

    void initializeDeepLinks();

    return () => cleanup?.();
  }, [handleAuthCallbackUrl]);
}
