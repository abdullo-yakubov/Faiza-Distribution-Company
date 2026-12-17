import {useEffect, useRef} from 'react';
import {api} from '../services/api.js';

// A visible human interaction can produce at most one pulse per minute.
export function useActivityPulse(enabled, page) {
  const lastSent = useRef(0);
  useEffect(() => {
    if (!enabled) return;
    const onAction = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastSent.current < 60_000) return;
      lastSent.current = now;
      api('/activity/pulse', {method: 'POST', body: {module: page}}).catch(() => {});
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    events.forEach(name => window.addEventListener(name, onAction, {passive: true}));
    return () => events.forEach(name => window.removeEventListener(name, onAction));
  }, [enabled, page]);
}
