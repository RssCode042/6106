// Google Analytics 4 & Google Tag Manager integration with Consent Mode v2

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export const GA_MEASUREMENT_ID = (import.meta.env.VITE_GA_MEASUREMENT_ID as string) || 'G-7WNFDXV780';
export const GTM_CONTAINER_ID = (import.meta.env.VITE_GTM_ID as string) || 'GTM-PGMD485Q';

let analyticsInitialized = false;

function sendPageView(pagePath: string, pageTitle?: string) {
  if (typeof window === 'undefined') return;

  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    event: 'virtual_page_view',
    page_path: pagePath,
    page_title: pageTitle || document.title,
    page_location: window.location.href
  });
}

/**
 * Initialize DataLayer, Consent Mode v2 defaults, and load GTM script.
 */
export function initAnalytics() {
  if (typeof window === 'undefined') return;
  if (analyticsInitialized) return;
  analyticsInitialized = true;

  window.dataLayer = window.dataLayer || [];

  function gtag(...args: unknown[]) {
    window.dataLayer.push(args);
  }
  window.gtag = gtag;

  // 1. Проверка на запазения избор
  const savedConsent = localStorage.getItem('cookie-consent-accepted');
  const isGranted = savedConsent === 'all';

  // 2. Consent Mode v2 Default статус (Задължително ПРЕДИ зареждане на GTM)
  gtag('consent', 'default', {
    analytics_storage: isGranted ? 'granted' : 'denied',
    ad_storage: isGranted ? 'granted' : 'denied',
    ad_user_data: isGranted ? 'granted' : 'denied',
    ad_personalization: isGranted ? 'granted' : 'denied',
    functionality_storage: 'granted',
    security_storage: 'granted',
    wait_for_update: 500
  });

  gtag('js', new Date());

  // 3. Зареждане САМО на GTM (Google Tag Manager)
  if (GTM_CONTAINER_ID && !document.getElementById('gtm-script')) {
    window.dataLayer.push({
      'gtm.start': new Date().getTime(),
      event: 'gtm.js'
    });
    const script = document.createElement('script');
    script.id = 'gtm-script';
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtm.js?id=${GTM_CONTAINER_ID}`;
    document.head.appendChild(script);
  }
}

/**
 * Track route / page view change in React Router
 */
export function trackPageView(pagePath: string, pageTitle?: string) {
  if (typeof window === 'undefined') return;
  // Винаги изпращаме събитието към dataLayer — GTM управлява бисквитките според consent статуса
  sendPageView(pagePath, pageTitle);
}

/**
 * Update Google Consent Mode status when user accepts/rejects cookies
 */
export function updateConsent(acceptedAll: boolean) {
  if (typeof window === 'undefined' || !window.gtag) return;

  const status = acceptedAll ? 'granted' : 'denied';

  window.gtag('consent', 'update', {
    analytics_storage: status,
    ad_storage: status,
    ad_user_data: status,
    ad_personalization: status
  });

  if (window.dataLayer) {
    window.dataLayer.push({
      event: 'consent_updated',
      analytics_consent: status
    });
  }
}

/**
 * Track custom events
 */
export function trackCustomEvent(eventName: string, params: Record<string, unknown> = {}) {
  if (typeof window === 'undefined') return;

  if (window.dataLayer) {
    window.dataLayer.push({
      event: eventName,
      ...params
    });
  }
}