'use client';

import { useEffect } from 'react';
import { loadGoogleTagManager } from '../../lib/googleTagManager';

export default function GoogleTagManager({ containerId, siteOrigin }) {
  useEffect(() => {
    loadGoogleTagManager(containerId, siteOrigin);
  }, [containerId, siteOrigin]);

  return null;
}
