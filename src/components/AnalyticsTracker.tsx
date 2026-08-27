import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { initAnalytics, trackPageView } from '../lib/analytics';

export default function AnalyticsTracker() {
  const location = useLocation();
  const initialized = useRef(false);

  useEffect(() => {
    // 1. Инициализираме analytics & consent mode само веднъж при зареждане
    if (!initialized.current) {
      initAnalytics();
      initialized.current = true;
    }

    // 2. При всяка промяна на маршрута изпращаме виртуалния page view
    const fullPath = location.pathname + location.search + location.hash;
    trackPageView(fullPath);
  }, [location]);

  return null;
}