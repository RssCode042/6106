import { useState, useEffect, useCallback } from 'react';
import { Gift, ShieldAlert, LogOut, Loader2, CheckCircle2, Clock, Trophy, Ban } from 'lucide-react';
import SEO from '../components/SEO';
import RaffleDrum, { type DrawRound } from '../components/RaffleDrum';
import { useTheme } from '../lib/ThemeContext';
import logo from '../assets/logo.svg';
import logoDark from '../assets/logoDark.svg';

interface DrawSessionData {
  campaignId: number;
  taxiCompanyId: number;
  campaignName: string;
  administratorId: string;
  expiresAtUtc: string;
  campaignCompleted: boolean;
  rounds: DrawRound[];
}

const ROUND_STATE_LABELS: Record<DrawRound['state'], { text: string; badgeClass: string }> = {
  pending: {
    text: 'Чака теглене',
    badgeClass: 'bg-gray-100 text-gray-700 dark:bg-slate-800 dark:text-gray-300',
  },
  nominated: {
    text: 'Има номинация',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  },
  completed: {
    text: 'Потвърдена',
    badgeClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  },
  unallocated: {
    text: 'Неразпределена',
    badgeClass: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  },
};

export default function RaffleDrawPage() {
  const { theme } = useTheme();
  const [isLoading, setIsLoading] = useState(true);
  const [csrfToken, setCsrfToken] = useState<string>('');
  const [session, setSession] = useState<DrawSessionData | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const loadState = useCallback(async () => {
    try {
      const res = await fetch('/api/draw/state', {
        method: 'GET',
        credentials: 'include',
      });

      if (res.status === 401 || res.status === 403) {
        setSession(null);
        setCsrfToken('');
        setAccessError('Достъпът е невалиден или е изтекъл. Отворете страницата от Monitor.');
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.session || !data.csrfToken) {
        setAccessError(
          data.message || 'Достъпът е невалиден или е изтекъл. Отворете страницата от Monitor.'
        );
        return;
      }

      setCsrfToken(data.csrfToken);
      setSession(data.session);
      setAccessError(null);
    } catch {
      setAccessError('Грешка при свързване със сървъра за теглене.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleSessionExpired = useCallback((message?: string) => {
    setSession(null);
    setCsrfToken('');
    setAccessError(message || 'Достъпът е невалиден или е изтекъл. Отворете страницата от Monitor.');
  }, []);

  const handleLogout = async () => {
    if (isLoggingOut || !csrfToken) return;
    setIsLoggingOut(true);
    try {
      await fetch('/api/draw/logout', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
      });
    } finally {
      setIsLoggingOut(false);
      setSession(null);
      setCsrfToken('');
      setAccessError('Излязохте от сесията за теглене. За ново отваряне използвайте Monitor.');
    }
  };

  const sortedRounds = session?.rounds
    ? [...session.rounds].sort((a, b) => a.position - b.position)
    : [];

  // Recover nominated round first on refresh, otherwise first pending round
  const activeRound =
    sortedRounds.find((r) => r.state === 'nominated') ||
    sortedRounds.find((r) => r.state === 'pending') ||
    null;

  return (
    <>
      <SEO
        title="Живо теглене на томболата | Ен Такси 6106"
        description="Защитена страница за провеждане на теглене в томболата на Ен Такси 6106."
        canonicalUrl="https://6106.bg/tombola/draw"
      />
      <main className="min-h-screen py-8 md:py-12 bg-[#FED500] dark:bg-slate-950 flex items-center justify-center">
        <div className="max-w-3xl w-full mx-auto px-4 sm:px-6">
          {isLoading ? (
            <div className="bg-white dark:bg-slate-900 rounded-lg p-12 text-center shadow-xl border border-gray-100 dark:border-slate-800">
              <Loader2 className="w-10 h-10 text-[#2A3182] dark:text-[#FED500] animate-spin mx-auto mb-3" />
              <p className="text-sm font-bold text-[#2A3182] dark:text-white">
                Проверка на сесията за теглене...
              </p>
            </div>
          ) : accessError || !session ? (
            <div className="bg-white dark:bg-slate-900 rounded-lg p-8 sm:p-10 text-center shadow-xl border-2 border-[#2A3182] dark:border-[#FED500]">
              <div className="w-14 h-14 rounded-full bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto mb-4">
                <ShieldAlert className="w-8 h-8" />
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-[#2A3182] dark:text-white mb-2">
                Достъпът е ограничен
              </h1>
              <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 max-w-md mx-auto">
                {accessError || 'Достъпът е невалиден или е изтекъл. Отворете страницата от Monitor.'}
              </p>
            </div>
          ) : (
            <>
              {/* Branded Header + Logout */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-6">
                <img
                  src={theme === 'dark' ? logoDark : logo}
                  alt="Ен Такси 6106"
                  width="140"
                  height="44"
                  className="h-9 w-auto"
                />
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2A3182] text-white dark:bg-slate-800 dark:text-[#FED500] text-xs font-bold uppercase tracking-wider hover:opacity-90 transition shadow-sm disabled:opacity-50"
                >
                  {isLoggingOut ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <LogOut className="w-4 h-4" />
                  )}
                  <span>Изход</span>
                </button>
              </div>

              <div className="text-center mb-6">
                <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-accent text-white text-xs font-extrabold uppercase tracking-wider shadow-sm">
                  <Gift className="w-3.5 h-3.5" />
                  {session.campaignName || `Кампания #${session.campaignId}`}
                </span>
                <h1 className="text-2xl sm:text-4xl font-black text-[#2A3182] dark:text-[#FED500] mt-3">
                  {session.campaignCompleted
                    ? 'Тегленето е приключило!'
                    : activeRound
                      ? activeRound.prizeName
                      : 'Всички награди са обработени'}
                </h1>
              </div>

              {/* Active Round Drum or Campaign Completed Summary */}
              {!session.campaignCompleted && activeRound ? (
                <div className="mb-8">
                  <RaffleDrum
                    campaignId={session.campaignId}
                    campaignName={session.campaignName}
                    round={activeRound}
                    csrfToken={csrfToken}
                    onSessionExpired={handleSessionExpired}
                    onDrawFinished={loadState}
                  />
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-lg p-8 text-center shadow-xl border-2 border-[#2A3182] dark:border-[#FED500] mb-8">
                  <Trophy className="w-12 h-12 text-[#FED500] mx-auto mb-3" />
                  <h2 className="text-2xl font-black text-[#2A3182] dark:text-white mb-2">
                    Тегленето приключи успешно
                  </h2>
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    Всички награди в кампания „{session.campaignName}“ са финализирани.
                  </p>
                </div>
              )}

              {/* Rounds / Prizes Progress List */}
              {sortedRounds.length > 0 && (
                <div className="bg-white dark:bg-slate-900 rounded-lg p-5 sm:p-6 shadow-md border border-gray-100 dark:border-slate-800">
                  <h2 className="text-sm uppercase font-extrabold tracking-wider text-[#2A3182] dark:text-[#FED500] mb-4">
                    Награди в кампанията
                  </h2>
                  <div className="space-y-2.5">
                    {sortedRounds.map((r) => {
                      const meta = ROUND_STATE_LABELS[r.state] || ROUND_STATE_LABELS.pending;
                      const isCurrent = activeRound?.requestId === r.requestId;
                      return (
                        <div
                          key={r.requestId}
                          className={`flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-lg border ${
                            isCurrent
                              ? 'border-[#2A3182] bg-[#2A3182]/5 dark:border-[#FED500] dark:bg-[#FED500]/10'
                              : 'border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-800/50'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span className="w-7 h-7 rounded-full bg-[#FED500] text-[#2A3182] font-black text-xs flex items-center justify-center">
                              #{r.position}
                            </span>
                            <div>
                              <p className="font-bold text-sm text-[#2A3182] dark:text-white">
                                {r.prizeName}
                              </p>
                              {r.winnerPhoneNumber && r.state === 'completed' && (
                                <p className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                  Победител: {r.winnerPhoneNumber}
                                </p>
                              )}
                            </div>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${meta.badgeClass}`}
                          >
                            {r.state === 'completed' && <CheckCircle2 className="w-3.5 h-3.5" />}
                            {r.state === 'pending' && <Clock className="w-3.5 h-3.5" />}
                            {r.state === 'unallocated' && <Ban className="w-3.5 h-3.5" />}
                            <span>{meta.text}</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </>
  );
}
