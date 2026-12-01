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

  const pageViewParams = {
    page_path: pagePath,
    page_title: pageTitle || document.title,
    page_location: window.location.href
  };

  if (window.gtag) {
    window.gtag('event', 'page_view', pageViewParams);
    return;
  }

  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: 'page_view', ...pageViewParams });
}

/**
 * Ensure the dataLayer bridge exists. GTM is loaded once from index.html
 * before React starts so consent defaults are applied early enough.
 */
export function initAnalytics() {
  if (typeof window === 'undefined') return;
  if (analyticsInitialized) return;
  analyticsInitialized = true;

  window.dataLayer = window.dataLayer || [];

  if (!window.gtag) {
    window.gtag = (...args: unknown[]) => {
      window.dataLayer.push(args);
    };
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