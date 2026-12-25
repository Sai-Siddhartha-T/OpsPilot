import { useRealtimeEvents } from './useRealtimeEvents.js';

export function RealtimeProvider({ children }) {
  useRealtimeEvents();
  return children;
}
