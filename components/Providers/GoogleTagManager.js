'use client';

import { createContext, useContext, useEffect } from 'react';
import { startMeasurement } from '../../lib/googleTagManager';

const GoogleTagManagerConfig = createContext(null);

export function GoogleTagManagerProvider({ containerId, siteOrigin, children }) {
  return <GoogleTagManagerConfig value={containerId ? { containerId, siteOrigin } : null}>
    {children}
  </GoogleTagManagerConfig>;
}

export default function GoogleTagManager({ publicPage = false, user, authEvent }) {
  const config = useContext(GoogleTagManagerConfig);
  useEffect(() => {
    if (!config) return;
    if (!publicPage) {
      startMeasurement(config, user, authEvent);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    fetch('/api/auth/session', { cache: 'no-store', signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (!signal.aborted) startMeasurement(config, data?.user); })
      .catch(() => { /* Skip measurement if admin status is unknown. */ });
    return () => controller.abort();
  }, [config, publicPage, user, authEvent]);

  return null;
}
