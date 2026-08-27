// Google Analytics 4 & Google Tag Manager integration with Consent Mode v2

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

// Заложете твърди стойности като fallback, ако Vite .env променливите не се заредят
export const GA_MEASUREMENT_ID = (import.meta.env.VITE_GA_MEASUREMENT_ID as string) || 'G-PG01PXKLZG';
export const GTM_CONTAINER_ID = (import.meta.env.VITE_GTM_ID as string) || 'GTM-MPG9VBH8';

let analyticsInitialized = false;
let consentGranted = false;
let pendingPageView: { pagePath: string; pageTitle?: string } | null = null;

function sendPageView(pagePath: string, pageTitle?: string) {
  if (typeof window === 'undefined') return;

  window.gtag?.('event', 'page_view', {
    page_path: pagePath,
    page_title: pageTitle || document.title,
    page_location: window.location.href,
    debug_mode: true
  });

  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    event: 'virtual_page_view',
    page_path: pagePath,
    page_title: pageTitle || document.title,
    page_location: window.location.href
  });
}

/**
 * Initialize DataLayer, Consent Mode v2 defaults, and load GTM/GA4 script.
 */
export function initAnalytics() {
  if (typeof window === 'undefined') return;
  if (analyticsInitialized) return;
  analyticsInitialized = true;

  window.dataLayer = window.dataLayer || [];

  function gtag(...args: unknown[]) {
    window.dataLayer.push(arguments);
  }
  window.gtag = gtag;

  // 1. Проверка на запазения избор (ако има такъв)
  const savedConsent = localStorage.getItem('cookie-consent-accepted');
  consentGranted = savedConsent === 'all';

  // 2. Consent Mode v2 Default статус (Задължително ПРЕДИ зареждане на GTM)
  gtag('consent', 'default', {
    analytics_storage: consentGranted ? 'granted' : 'denied',
    ad_storage: consentGranted ? 'granted' : 'denied',
    ad_user_data: consentGranted ? 'granted' : 'denied',
    ad_personalization: consentGranted ? 'granted' : 'denied',
    functionality_storage: 'granted',
    security_storage: 'granted',
    wait_for_update: 500
  });

  gtag('js', new Date());

  // Load GA4 directly so tracking does not depend on a GTM tag configuration.
  if (GA_MEASUREMENT_ID && !document.getElementById('ga4-script')) {
    const script = document.createElement('script');
    script.id = 'ga4-script';
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
    document.head.appendChild(script);
    gtag('config', GA_MEASUREMENT_ID, { send_page_view: false, debug_mode: true });
  }

  // 3. Зареждане на GTM (Google Tag Manager)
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
  pendingPageView = { pagePath, pageTitle };
  if (consentGranted) {
    sendPageView(pagePath, pageTitle);
    pendingPageView = null;
  }
}

/**
 * Update Google Consent Mode status when user accepts/rejects cookies
 */
export function updateConsent(acceptedAll: boolean) {
  if (typeof window === 'undefined' || !window.gtag) return;

  const status = acceptedAll ? 'granted' : 'denied';
  consentGranted = acceptedAll;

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

  if (acceptedAll && pendingPageView) {
    sendPageView(pendingPageView.pagePath, pendingPageView.pageTitle);
    pendingPageView = null;
  }
}

/**
 * Track custom events
 */
export function trackCustomEvent(eventName: string, params: Record<string, unknown> = {}) {
  if (typeof window === 'undefined') return;

  if (window.dataLayer && consentGranted) {
    window.dataLayer.push({
      event: eventName,
      ...params
    });
  }
}