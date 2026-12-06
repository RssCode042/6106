/**
 * Utility functions for raffle token parsing and API communication.
 * Connects to: https://ntaxi-campaign.st-soft.eu
 */

import { CAMPAIGN_CONFIG } from '../config/campaignConfig';

export type RaffleState =
  | 'registration_required'
  | 'registered'
  | 'awaiting_draw'
  | 'drawn'
  | 'not_started'
  | 'registration_closed'
  | 'cancelled'
  | 'unavailable';

export type RaffleView = 'register' | 'participation' | 'results' | 'message';

export type RaffleRegisterStatus = 'success' | 'already_registered' | 'error';

export interface RaffleWinnerItem {
  prizeName?: string;
  prizeTitle?: string;
  prize?: string;
  title?: string;
  name?: string;
  place?: number | string;
  rank?: number | string;
  position?: number | string;
  last4?: string;
  phoneLast4?: string;
  winnerLast4?: string;
  maskedPhone?: string;
  phoneNumber?: string;
  phone?: string;
}

export type RafflePrizeItem = string | RaffleWinnerItem;

export interface RaffleInitResponse {
  status: 'success' | 'error';
  state?: RaffleState;
  view?: RaffleView;
  campaignId: number;
  campaignStatus?: string;
  termsVersion?: string;
  isRegistered?: boolean;
  registeredAtUtc?: string | null;
  entryCount?: number | null;
  participantCount?: number | null;
  serverTimeUtc?: string | null;
  startsAtUtc?: string | null;
  endsAtUtc?: string | null;
  drawAtUtc?: string | null;
  remainingSeconds?: number | null;
  canRegister?: boolean;
  canUnregister?: boolean;
  isWinner?: boolean | null;
  winners?: Array<RaffleWinnerItem | string>;
  ownPrizes?: RafflePrizeItem[];
  drawId?: number | string | null;
  completedAtUtc?: string | null;
  code?: string;
  message?: string;
}

export interface RaffleRegistrationResponse {
  status: RaffleRegisterStatus;
  success: boolean;
  message: string;
  campaignId?: number;
  registeredAtUtc?: string;
  maskedPhone?: string;
}

export interface RaffleUnregisterResponse {
  status: 'success' | 'error';
  success: boolean;
  message: string;
}

export interface RaffleDrawResponse {
  status: 'success' | 'error';
  success: boolean;
  campaignId?: number;
  winner?: string;
  winners?: Array<RaffleWinnerItem | string>;
  message?: string;
}

export interface RaffleShuffleResponse {
  success: boolean;
  numbers: string[];
  nominatedWinner?: string;
  totalEntries?: number;
  message?: string;
}

export interface RaffleCheckResponse {
  status: 'success' | 'error';
  success: boolean;
  campaignId?: number;
  campaignStatus?: string;
  startsAtUtc?: string | null;
  endsAtUtc?: string | null;
  drawAtUtc?: string | null;
  drawId?: number | string | null;
  entryCount?: number | null;
  participantCount?: number | null;
  completedAtUtc?: string | null;
  winners?: Array<RaffleWinnerItem | string>;
  message?: string;
}

/**
 * Safely decodes base64 strings (URL-safe or standard)
 */
export function safeBase64Decode(str: string): string | null {
  try {
    let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) {
      base64 += '=';
    }
    return decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
  } catch {
    try {
      return atob(str);
    } catch {
      return null;
    }
  }
}

/**
 * Normalizes phone number into standard international format e.g. +359888123456
 */
export function formatPhoneNumber(phone: string): string {
  let cleaned = phone.replace(/[\s\-\(\)]/g, '');
  if (cleaned.startsWith('00359')) {
    cleaned = '+359' + cleaned.slice(5);
  } else if (cleaned.startsWith('359')) {
    cleaned = '+' + cleaned;
  } else if (cleaned.startsWith('0') && cleaned.length === 10) {
    cleaned = '+359' + cleaned.slice(1);
  } else if (!cleaned.startsWith('+') && cleaned.length >= 9) {
    cleaned = '+' + cleaned;
  }
  return cleaned;
}

/**
 * Extracts and partially decodes/formats phone number & campaignId from URL
 * Supports: ?PhoneNumber=359888461009, ?phone=..., JSON query, or base64 token
 */
export function parsePhoneFromUrl(searchParams: URLSearchParams): {
  rawPhone: string | null;
  maskedPhone: string | null;
  campaignId: number;
} {
  let directPhone =
    searchParams.get('PhoneNumber') ||
    searchParams.get('phoneNumber') ||
    searchParams.get('phone') ||
    searchParams.get('tel');

  // Support raw JSON query string e.g. ?{"PhoneNumber":"359888461009"}
  if (!directPhone) {
    const rawQuery = searchParams.toString();
    if (rawQuery) {
      try {
        const decodedQuery = decodeURIComponent(rawQuery);
        const match =
          decodedQuery.match(/"PhoneNumber"\s*:\s*"([^"]+)"/i) ||
          decodedQuery.match(/"phone"\s*:\s*"([^"]+)"/i);
        if (match && match[1]) {
          directPhone = match[1];
        }
      } catch {
        // ignore malformed URI sequence
      }
    }
  }

  const token =
    searchParams.get('token') ||
    searchParams.get('auth_token') ||
    searchParams.get('data') ||
    searchParams.get('t');

  if (!directPhone && token) {
    const decoded = safeBase64Decode(token);
    if (decoded) {
      try {
        const json = JSON.parse(decoded);
        if (json.PhoneNumber) directPhone = json.PhoneNumber;
        else if (json.phoneNumber) directPhone = json.phoneNumber;
        else if (json.phone) directPhone = json.phone;
      } catch {
        if (/^\+?[0-9\s-]{6,15}$/.test(decoded.trim())) {
          directPhone = decoded.trim();
        }
      }
    }
  }

  const urlCampaignId =
    searchParams.get('campaignId') ||
    searchParams.get('campaign_id') ||
    searchParams.get('cid');
  const campaignId = urlCampaignId ? Number(urlCampaignId) : CAMPAIGN_CONFIG.campaignId;

  const formattedPhone = directPhone ? formatPhoneNumber(directPhone) : null;
  const maskedPhone = formattedPhone ? maskPhoneNumber(formattedPhone) : null;

  return {
    rawPhone: formattedPhone,
    maskedPhone,
    campaignId,
  };
}

/**
 * Masks phone number for privacy: e.g. +359888461009 -> +359 88 ••• ••09
 */
export function maskPhoneNumber(phone: string): string {
  const cleaned = phone.replace(/[\s-]/g, '');
  if (cleaned.length < 6) return phone;
  const start = cleaned.slice(0, cleaned.startsWith('+') ? 6 : 4);
  const end = cleaned.slice(-2);
  return `${start} ••• ••${end}`;
}

/**
 * 1. POST /raffle/init
 * Body: { campaignId, phoneNumber }
 */
export async function initRaffle(params: {
  phoneNumber: string;
  campaignId?: number;
}): Promise<RaffleInitResponse> {
  const apiUrl = CAMPAIGN_CONFIG.apiBaseUrl;
  const campaignId = params.campaignId || CAMPAIGN_CONFIG.campaignId;
  const bearerToken = CAMPAIGN_CONFIG.bearerToken;
  const formattedPhone = formatPhoneNumber(params.phoneNumber);

  try {
    const res = await fetch(`${apiUrl}/raffle/init`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({
        campaignId,
        phoneNumber: formattedPhone,
      }),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok || data.status === 'error') {
      return {
        status: 'error',
        campaignId,
        code: data.code,
        message:
          data.code === 'invalid_phone'
            ? 'Невалиден телефонен номер. Моля, въведете валиден мобилен номер.'
            : data.message || data.error || `Грешка при инициализация (${res.status})`,
      };
    }

    return {
      status: 'success',
      state: data.state,
      view: data.view,
      campaignId: data.campaignId ?? campaignId,
      campaignStatus: data.campaignStatus,
      termsVersion: data.termsVersion,
      isRegistered: data.isRegistered,
      registeredAtUtc: data.registeredAtUtc,
      entryCount: data.entryCount,
      participantCount: data.participantCount,
      serverTimeUtc: data.serverTimeUtc,
      startsAtUtc: data.startsAtUtc,
      endsAtUtc: data.endsAtUtc,
      drawAtUtc: data.drawAtUtc,
      remainingSeconds: data.remainingSeconds,
      canRegister: data.canRegister,
      canUnregister: data.canUnregister,
      isWinner: data.isWinner,
      winners: Array.isArray(data.winners) ? data.winners : [],
      ownPrizes: Array.isArray(data.ownPrizes) ? data.ownPrizes : [],
      drawId: data.drawId,
      completedAtUtc: data.completedAtUtc,
    };
  } catch (err: unknown) {
    const error = err as Error;
    return {
      status: 'error',
      campaignId,
      message: error.message || 'Възникна грешка при свързване със сървъра.',
    };
  }
}

/**
 * 2. POST /raffle/register
 */
export async function registerForRaffle(params: {
  phoneNumber: string;
  participationConsent: boolean;
  phoneUseConsent: boolean;
  campaignId?: number;
  termsVersion?: string;
  bearerToken?: string;
}): Promise<RaffleRegistrationResponse> {
  const apiUrl = CAMPAIGN_CONFIG.apiBaseUrl;
  const campaignId = params.campaignId || CAMPAIGN_CONFIG.campaignId;
  const termsVersion = params.termsVersion || CAMPAIGN_CONFIG.termsVersion;
  const bearerToken = params.bearerToken || CAMPAIGN_CONFIG.bearerToken;

  const formattedPhone = formatPhoneNumber(params.phoneNumber);

  try {
    const res = await fetch(`${apiUrl}/raffle/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({
        campaignId,
        phoneNumber: formattedPhone,
        participationConsent: params.participationConsent,
        phoneUseConsent: params.phoneUseConsent,
        termsVersion,
      }),
    });

    const data = await res.json().catch(() => ({}));

    const status: RaffleRegisterStatus =
      data.status === 'already_registered'
        ? 'already_registered'
        : data.status === 'success' || res.ok
        ? 'success'
        : 'error';

    if (status === 'already_registered') {
      return {
        status: 'already_registered',
        success: true,
        campaignId: data.campaignId || campaignId,
        registeredAtUtc: data.registeredAtUtc,
        message: 'Вече сте записан за участие в тази томбола!',
        maskedPhone: maskPhoneNumber(formattedPhone),
      };
    }

    if (status === 'error' || !res.ok) {
      throw new Error(data.message || data.error || `Грешка при регистрация (${res.status})`);
    }

    return {
      status: 'success',
      success: true,
      campaignId: data.campaignId || campaignId,
      registeredAtUtc: data.registeredAtUtc,
      message: 'Вие се записахте успешно за томболата!',
      maskedPhone: maskPhoneNumber(formattedPhone),
    };
  } catch (err: unknown) {
    const error = err as Error;
    return {
      status: 'error',
      success: false,
      message: error.message || 'Възникна грешка при свързване със сървъра.',
    };
  }
}

/**
 * 3. POST /raffle/unregister
 */
export async function unregisterFromRaffle(params: {
  phoneNumber: string;
  campaignId?: number;
  bearerToken?: string;
}): Promise<RaffleUnregisterResponse> {
  const apiUrl = CAMPAIGN_CONFIG.apiBaseUrl;
  const campaignId = params.campaignId || CAMPAIGN_CONFIG.campaignId;
  const bearerToken = params.bearerToken || CAMPAIGN_CONFIG.bearerToken;
  const formattedPhone = formatPhoneNumber(params.phoneNumber);

  try {
    const res = await fetch(`${apiUrl}/raffle/unregister`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({
        campaignId,
        phoneNumber: formattedPhone,
      }),
    });

    const data = await res.json().catch(() => ({}));
    const isSuccess = data.status === 'success' || res.ok;

    if (!isSuccess) {
      throw new Error(data.message || data.error || 'Неуспешно отписване от томболата.');
    }

    return {
      status: 'success',
      success: true,
      message: data.message || 'Участието ви беше отменено успешно.',
    };
  } catch (err: unknown) {
    const error = err as Error;
    return {
      status: 'error',
      success: false,
      message: error.message || 'Грешка при комуникация със сървъра.',
    };
  }
}

/**
 * 4. POST /raffle/shuffle
 * Изпраща команда за разбъркване и по желание взима списък с маскирани номера за визуализация.
 */
export async function shuffleRaffle(params: {
  campaignId?: number;
  bearerToken?: string;
}): Promise<RaffleShuffleResponse> {
  const apiUrl = CAMPAIGN_CONFIG.apiBaseUrl;
  const campaignId = params.campaignId || CAMPAIGN_CONFIG.campaignId;
  const bearerToken = params.bearerToken || CAMPAIGN_CONFIG.bearerToken;

  try {
    const res = await fetch(`${apiUrl}/raffle/shuffle`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({
        campaignId,
      }),
    });

    if (!res.ok) {
      return { success: false, numbers: [] };
    }

    const data = await res.json().catch(() => ({}));
    const rawList: unknown[] =
      data.numbers || data.phones || data.participants || data.entries || [];

    const numbers = Array.isArray(rawList)
      ? rawList
          .map((item) => {
            if (typeof item === 'string') return item;
            if (item && typeof item === 'object') {
              const obj = item as Record<string, unknown>;
              return String(
                obj.maskedPhone || obj.phoneNumber || obj.phone || obj.last4 || ''
              );
            }
            return '';
          })
          .filter(Boolean)
      : [];

    const nominatedWinner: string | undefined =
      data.winner ||
      data.winnerPhone ||
      data.winner_phone ||
      data.nominatedWinner ||
      data.maskedWinner ||
      undefined;

    return {
      success: true,
      numbers,
      nominatedWinner,
      totalEntries: typeof data.totalEntries === 'number' ? data.totalEntries : undefined,
      message: data.message,
    };
  } catch {
    return { success: false, numbers: [] };
  }
}

/**
 * 5. POST /raffle/draw
 */
export async function drawRaffleWinner(params: {
  campaignId?: number;
  duration?: number;
  bearerToken?: string;
}): Promise<RaffleDrawResponse> {
  const apiUrl = CAMPAIGN_CONFIG.apiBaseUrl;
  const campaignId = params.campaignId || CAMPAIGN_CONFIG.campaignId;
  const bearerToken = params.bearerToken || CAMPAIGN_CONFIG.bearerToken;

  try {
    const res = await fetch(`${apiUrl}/raffle/draw`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({
        campaignId,
        duration: params.duration || 5,
      }),
    });

    const data = await res.json().catch(() => ({}));
    const isSuccess = data.status === 'success' || res.ok;

    if (!isSuccess) {
      throw new Error(data.message || data.error || 'Грешка при провеждане на тегленето.');
    }

    const firstWinnerFromList = Array.isArray(data.winners) && data.winners.length > 0
      ? data.winners[0]
      : null;

    let winnerText: string | undefined =
      data.winner ||
      data.winnerPhone ||
      data.winner_phone ||
      data.maskedPhone ||
      data.phoneNumber;

    if (!winnerText && firstWinnerFromList) {
      if (typeof firstWinnerFromList === 'string') {
        winnerText = firstWinnerFromList;
      } else if (typeof firstWinnerFromList === 'object') {
        const w = firstWinnerFromList as RaffleWinnerItem;
        winnerText =
          w.maskedPhone ||
          w.phoneNumber ||
          w.phone ||
          (w.last4 || w.phoneLast4 || w.winnerLast4
            ? `•••• ${w.last4 || w.phoneLast4 || w.winnerLast4}`
            : undefined);
      }
    }

    return {
      status: 'success',
      success: true,
      campaignId: data.campaignId || campaignId,
      winner: winnerText,
      winners: Array.isArray(data.winners) ? data.winners : undefined,
      message: data.message,
    };
  } catch (err: unknown) {
    const error = err as Error;
    return {
      status: 'error',
      success: false,
      message: error.message || 'Сървърна грешка при тегленето.',
    };
  }
}

/**
 * 5. POST /raffle/check
 */
export async function checkRaffleStatus(params: {
  campaignId?: number;
  phoneNumber?: string;
  bearerToken?: string;
}): Promise<RaffleCheckResponse> {
  const apiUrl = CAMPAIGN_CONFIG.apiBaseUrl;
  const campaignId = params.campaignId || CAMPAIGN_CONFIG.campaignId;
  const bearerToken = params.bearerToken || CAMPAIGN_CONFIG.bearerToken;

  try {
    const res = await fetch(`${apiUrl}/raffle/check`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({
        campaignId,
        phoneNumber: params.phoneNumber ? formatPhoneNumber(params.phoneNumber) : undefined,
      }),
    });

    const data = await res.json().catch(() => ({}));
    return {
      status: res.ok && data.status !== 'error' ? 'success' : 'error',
      success: res.ok && data.status !== 'error',
      campaignId: data.campaignId || campaignId,
      campaignStatus: data.campaignStatus,
      startsAtUtc: data.startsAtUtc,
      endsAtUtc: data.endsAtUtc,
      drawAtUtc: data.drawAtUtc,
      drawId: data.drawId,
      entryCount: data.entryCount,
      participantCount: data.participantCount,
      completedAtUtc: data.completedAtUtc,
      winners: Array.isArray(data.winners) ? data.winners : [],
      message: data.message,
    };
  } catch (err: unknown) {
    const error = err as Error;
    return {
      status: 'error',
      success: false,
      message: error.message,
    };
  }
}
