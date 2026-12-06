/**
 * Конфигурация за активната кампания / томбола на Ен Такси 6106.
 * Този файл позволява лесна промяна на параметрите за всяка следваща кампания.
 * Стойностите могат да се задават тук или да се презаписват от .env файла.
 */

export interface CampaignConfig {
  campaignId: number;
  termsVersion: string;
  apiBaseUrl: string;
  bearerToken: string;
  endDate: string;
  prizeName: string;
  bannerBadge: string;
  campaignPeriod: string;
  drawIframeUrl: string;
}

const isLocalhost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

export const CAMPAIGN_CONFIG: CampaignConfig = {
  // Номер на текущата кампания (от базата данни)
  campaignId: Number(import.meta.env.VITE_RAFFLE_CAMPAIGN_ID || 1),

  // Версия на общите условия за кампанията
  termsVersion: import.meta.env.VITE_RAFFLE_TERMS_VERSION || '2026-12-v1',

  // Базов URL към бекенда на кампанията (на localhost минава през Vite proxy, за да няма CORS грешка)
  apiBaseUrl: isLocalhost
    ? '/api-campaign'
    : import.meta.env.VITE_RAFFLE_API_URL || 'https://ntaxi-campaign.st-soft.eu',

  // Постоянен Bearer Token за оторизация към API
  bearerToken: import.meta.env.VITE_RAFFLE_BEARER_TOKEN || '55cfb3ba37e3fc06326bae6cc7ec492bba842d9b8e9114fbdc25351abd46e6fb',

  // Краен срок на кампанията (за брояча)
  endDate: import.meta.env.VITE_RAFFLE_END_DATE || '2027-01-07T23:59:59',

  // Име на голямата награда
  prizeName: import.meta.env.VITE_RAFFLE_PRIZE_NAME || 'iPhone 18 Pro Max',

  // Текст на значката в банера
  bannerBadge: import.meta.env.VITE_RAFFLE_BANNER_BADGE || 'КОЛЕДНА ТОМБОЛА',

  // Период на кампанията в банера
  campaignPeriod: import.meta.env.VITE_RAFFLE_CAMPAIGN_PERIOD || '07.12.2026 - 07.01.2027',

  // URL за вграждане на тегленето чрез iframe от сървъра
  drawIframeUrl: import.meta.env.VITE_RAFFLE_DRAW_IFRAME_URL || '',
};
