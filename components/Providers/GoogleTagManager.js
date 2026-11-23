'use client';

import { createContext, useContext, useEffect } from 'react';
import { loadGoogleTagManager } from '../../lib/googleTagManager';

const GoogleTagManagerConfig = createContext(null);

export function GoogleTagManagerProvider({ containerId, siteOrigin, children }) {
  return <GoogleTagManagerConfig value={containerId ? { containerId, siteOrigin } : null}>
    {children}
  </GoogleTagManagerConfig>;
}

export default function GoogleTagManager() {
  const config = useContext(GoogleTagManagerConfig);
  useEffect(() => {
    if (config) loadGoogleTagManager(config.containerId, config.siteOrigin);
  }, [config]);

  return null;
}
