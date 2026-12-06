export interface DrawRound {
  prizeId: number;
  prizeName: string;
  requestId: string;
  position: number;
  state: 'pending' | 'nominated' | 'completed' | 'unallocated';
  roundId: string | null;
}
export interface DrawSession {
  campaignId: number;
  campaignName: string;
  expiresAtUtc: string;
  campaignCompleted: boolean;
  rounds: DrawRound[];
}
export interface ShuffleResult {
  state: 'nominated' | 'round_completed' | 'completed';
  roundId: string | null;
  phoneNumbers: string[];
  winnerPhoneNumber: string | null;
  prizeName: string | null;
}
export interface FinishResult {
  status: string;
  winnerPhoneNumber: string;
  prizeName: string;
  campaignCompleted: boolean;
}

async function request<T>(path: string, csrf?: string, body?: object): Promise<T> {
  const res = await fetch('/api/tombola/draw/' + path, {
    method: csrf ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
    headers: csrf ? { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf } : {},
    body: csrf ? JSON.stringify(body ?? {}) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Операцията не е изпълнена (HTTP ${res.status}). Отворете страницата от Monitor.`);
  return data as T;
}
export const loadDrawSession = () => request<{ session: DrawSession; csrfToken: string }>('state');
export const shuffleSession = (csrf: string, requestId: string) => request<ShuffleResult>('shuffle', csrf, { requestId });
export const finishSession = (csrf: string, roundId: string) => request<FinishResult>('finish', csrf, { roundId });
export const logoutSession = (csrf: string) => request('logout', csrf);
