import { create } from 'zustand';

interface AnalyticsEvent {
  name: string;
  properties: Record<string, unknown>;
  createdAt: string;
}

interface AnalyticsState {
  sessionId: string | null;
  events: AnalyticsEvent[];
  isEnabled: boolean;
}

export const useAnalyticsStore = create<AnalyticsState>(() => ({
  sessionId: null,
  events: [],
  isEnabled: true,
}));
