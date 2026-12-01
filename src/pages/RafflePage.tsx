import { useState, useEffect, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Smartphone,
  Gift,
  CheckCircle2,
  ShieldCheck,
  Car,
  AlertCircle,
  Sparkles,
  Trophy,
  Loader2,
  XCircle,
  Clock,
  Ticket,
  RotateCw,
  CalendarClock,
  Ban,
  Lock,
  PartyPopper,
  Award,
} from 'lucide-react';
import SEO from '../components/SEO';
import RaffleCountdown from '../components/RaffleCountdown';
import RaffleDrum from '../components/RaffleDrum';
import {
  parsePhoneFromUrl,
  initRaffle,
  registerForRaffle,
  unregisterFromRaffle,
  checkRaffleStatus,
  maskPhoneNumber,
  formatPhoneNumber,
  type RaffleInitResponse,
  type RaffleCheckResponse,
  type RaffleState,
  type RaffleView,
  type RafflePrizeItem,
  type RaffleWinnerItem,
} from '../lib/raffleApi';
import { CAMPAIGN_CONFIG } from '../config/campaignConfig';

function formatBgDateTime(iso?: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString('bg-BG', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getEffectiveView(data: RaffleInitResponse): RaffleView {
  if (data.view) return data.view;
  switch (data.state) {
    case 'registration_required':
      return 'register';
    case 'registered':
    case 'awaiting_draw':
      return 'participation';
    case 'drawn':
      return 'results';
    default:
      return 'message';
  }
}

function renderPrizeLabel(item: RafflePrizeItem, index: number): { title: string; subtitle?: string } {
  if (typeof item === 'string') {
    return { title: item };
  }
  const title =
    item.prizeName ||
    item.prizeTitle ||
    item.prize ||
    item.title ||
    item.name ||
    `Награда #${index + 1}`;
  const rank = item.place ?? item.rank ?? item.position;
  return {
    title,
    subtitle: rank !== undefined ? `Позиция / Място: ${rank}` : undefined,
  };
}

function renderWinnerSummary(item: RaffleWinnerItem | string, index: number): {
  prize: string;
  phoneDisplay: string;
  place?: string;
} {
  if (typeof item === 'string') {
    return { prize: `Печеливш #${index + 1}`, phoneDisplay: item };
  }
  const prize =
    item.prizeName ||
    item.prizeTitle ||
    item.prize ||
    item.title ||
    item.name ||
    `Награда #${index + 1}`;
  const last4 = item.last4 || item.phoneLast4 || item.winnerLast4;
  const rawPhone = item.maskedPhone || item.phoneNumber || item.phone;
  const phoneDisplay = last4
    ? `•••• ${last4}`
    : rawPhone
    ? rawPhone
    : '—';
  const rank = item.place ?? item.rank ?? item.position;
  return {
    prize,
    phoneDisplay,
    place: rank !== undefined ? `#${rank}` : undefined,
  };
}

function getMessageStateInfo(state?: RaffleState, data?: RaffleInitResponse | null) {
  switch (state) {
    case 'not_started':
      return {
        icon: CalendarClock,
        iconClass: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
        title: 'Кампанията още не е започнала',
        description:
          'Очаквайте старта на томболата! След началото на кампанията всяко завършено пътуване с Ен Такси 6106 ще ви носи участие.',
        startsAt: formatBgDateTime(data?.startsAtUtc),
        endsAt: formatBgDateTime(data?.endsAtUtc),
        drawAt: formatBgDateTime(data?.drawAtUtc),
      };
    case 'registration_closed':
      return {
        icon: Lock,
        iconClass: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
        title: 'Регистрацията е затворена',
        description:
          'Срокът за записване в тази кампания е приключил и този телефонен номер не е регистриран за участие.',
        startsAt: null,
        endsAt: formatBgDateTime(data?.endsAtUtc),
        drawAt: formatBgDateTime(data?.drawAtUtc),
      };
    case 'cancelled':
      return {
        icon: Ban,
        iconClass: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
        title: 'Кампанията е отменена',
        description:
          'Тази кампания е отменена и не е активна за записване или теглене.',
        startsAt: null,
        endsAt: null,
        drawAt: null,
      };
    case 'unavailable':
    default:
      return {
        icon: AlertCircle,
        iconClass: 'bg-gray-100 text-gray-700 dark:bg-slate-800 dark:text-gray-300',
        title: 'Кампанията все още не е публикувана',
        description:
          'Кампанията все още е в подготовка (чернова) и не е достъпна за участие. Моля, опитайте отново по-късно.',
        startsAt: null,
        endsAt: null,
        drawAt: null,
      };
  }
}

export default function RafflePage() {
  const [searchParams] = useSearchParams();
  const showDrumOverride = searchParams.get('draw') === '1';

  const { rawPhone, campaignId } = parsePhoneFromUrl(searchParams);

  const [activePhone, setActivePhone] = useState<string | null>(rawPhone);
  const [phoneInput, setPhoneInput] = useState<string>(rawPhone || '');

  const [isLoadingInit, setIsLoadingInit] = useState<boolean>(Boolean(rawPhone));
  const [initData, setInitData] = useState<RaffleInitResponse | null>(null);
  const [checkData, setCheckData] = useState<RaffleCheckResponse | null>(null);

  // Two mandatory consents for registration
  const [participationConsent, setParticipationConsent] = useState(false);
  const [phoneUseConsent, setPhoneUseConsent] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUnregistering, setIsUnregistering] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Sync if URL changes
  useEffect(() => {
    if (rawPhone) {
      setActivePhone(rawPhone);
      setPhoneInput(rawPhone);
    }
  }, [rawPhone]);

  const loadInitState = useCallback(
    async (phone: string) => {
      setIsLoadingInit(true);
      setErrorMessage(null);
      try {
        const res = await initRaffle({
          phoneNumber: phone,
          campaignId,
        });
        setInitData(res);
        if (res.status === 'error') {
          setErrorMessage(res.message || 'Възникна грешка при проверка на участието.');
        }
      } catch {
        setErrorMessage('Възникна грешка при свързване със сървъра.');
      } finally {
        setIsLoadingInit(false);
      }
    },
    [campaignId]
  );

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (activePhone) {
      loadInitState(activePhone);
    } else {
      setIsLoadingInit(false);
      checkRaffleStatus({ campaignId }).then((res) => {
        if (res.success) setCheckData(res);
      });
    }
  }, [activePhone, campaignId, loadInitState]);

  const handlePhoneLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = phoneInput.trim();
    if (!trimmed) {
      setErrorMessage('Моля, въведете мобилен телефонен номер.');
      return;
    }
    const formatted = formatPhoneNumber(trimmed);
    setErrorMessage(null);
    setStatusMessage(null);
    setActivePhone(formatted);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePhone) {
      setErrorMessage('Моля, въведете вашия мобилен телефонен номер.');
      return;
    }
    if (!participationConsent || !phoneUseConsent) {
      setErrorMessage('За да участвате, моля потвърдете и двете съгласия за участие и използване на номера.');
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);
    setIsSubmitting(true);

    try {
      const response = await registerForRaffle({
        phoneNumber: activePhone,
        participationConsent,
        phoneUseConsent,
        campaignId: initData?.campaignId || campaignId,
        termsVersion: initData?.termsVersion || CAMPAIGN_CONFIG.termsVersion,
      });

      if (response.status === 'success' || response.status === 'already_registered') {
        setStatusMessage(response.message);
        await loadInitState(activePhone);
      } else {
        setErrorMessage(response.message);
      }
    } catch {
      setErrorMessage('Възникна неочаквана грешка. Моля, опитайте отново.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUnregister = async () => {
    if (!activePhone) return;
    if (!window.confirm('Сигурни ли сте, че искате да отмените участието си в томболата?')) return;

    setIsUnregistering(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await unregisterFromRaffle({
        phoneNumber: activePhone,
        campaignId: initData?.campaignId || campaignId,
      });

      if (res.success) {
        setParticipationConsent(false);
        setPhoneUseConsent(false);
        setStatusMessage('Участието ви беше отменено успешно.');
        await loadInitState(activePhone);
      } else {
        setErrorMessage(res.message);
      }
    } catch {
      setErrorMessage('Грешка при отписване.');
    } finally {
      setIsUnregistering(false);
    }
  };

  const displayPhone = activePhone ? maskPhoneNumber(activePhone) : null;
  const activeCampaignId = initData?.campaignId ?? checkData?.campaignId ?? campaignId;
  const effectiveTermsVersion = initData?.termsVersion || CAMPAIGN_CONFIG.termsVersion;
  const view: RaffleView | null =
    initData && initData.status === 'success' ? getEffectiveView(initData) : null;
  const state = initData?.state;

  // Determine countdown parameters based on server state
  const showTopCountdown =
    !isLoadingInit &&
    state !== 'drawn' &&
    state !== 'cancelled' &&
    state !== 'unavailable' &&
    state !== 'registration_closed';

  const countdownTargetDate =
    state === 'not_started'
      ? initData?.startsAtUtc
      : initData?.endsAtUtc || checkData?.endsAtUtc || CAMPAIGN_CONFIG.endDate;

  const countdownRemainingSeconds =
    state === 'not_started'
      ? null
      : state === 'awaiting_draw'
      ? 0
      : initData?.remainingSeconds ?? null;

  const countdownLabel =
    state === 'not_started'
      ? 'Оставащо време до старта на кампанията'
      : 'Оставащо време за записване и трупане на участия';

  return (
    <>
      <SEO
        title="Томбола за нов телефон | Ен Такси 6106 Стара Загора"
        description="Включете се в голямата томбола на Ен Такси 6106 за чисто нов смартфон! Всяко завършено пътуване с такси ви носи 1 участие."
        canonicalUrl="https://6106.bg/tombola"
      />

      <main className="min-h-screen py-8 md:py-14 bg-gradient-to-b from-yellow-50 via-gray-50 to-white dark:from-gray-950 dark:via-slate-900 dark:to-black">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          {/* Hero Banner */}
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-yellow-400 via-amber-400 to-yellow-500 p-6 sm:p-10 text-blue-950 shadow-xl mb-10 border-2 border-yellow-300">
            <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="max-w-xl text-center md:text-left">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-950 text-yellow-300 text-xs font-black uppercase tracking-wider mb-4 shadow">
                  <Gift className="w-3.5 h-3.5" />
                  Голяма кампания 6106 #{activeCampaignId}
                </span>
                <h1 className="text-3xl sm:text-4xl md:text-5xl font-black leading-tight tracking-tight">
                  Спечели {CAMPAIGN_CONFIG.prizeName}!
                </h1>
                <p className="mt-4 text-base sm:text-lg text-blue-950/90 font-medium leading-relaxed">
                  Пътувай удобно с такси в Стара Загора и спечели чисто нов телефон.
                  <strong className="block mt-1 font-extrabold">
                    Всяко реализирано пътуване с такси = 1 участие в жребия!
                  </strong>
                </p>
              </div>

              <div className="flex-shrink-0 w-32 h-32 sm:w-40 sm:h-40 rounded-full bg-blue-950/10 border-4 border-blue-950/20 flex flex-col items-center justify-center p-4 backdrop-blur shadow-inner">
                <Smartphone className="w-14 h-14 sm:w-16 sm:h-16 text-blue-950 animate-pulse" />
                <span className="text-[11px] font-extrabold uppercase mt-1 text-center tracking-wide">
                  Смартфон
                </span>
              </div>
            </div>
          </div>

          {/* Server-Synced Countdown */}
          {showTopCountdown && (countdownRemainingSeconds !== null || countdownTargetDate) && (
            <div className="mb-10">
              <RaffleCountdown
                remainingSeconds={countdownRemainingSeconds}
                targetDate={countdownTargetDate}
                label={countdownLabel}
                endedText="Очаква се теглене"
              />
            </div>
          )}

          {/* Main Interactive Card */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-xl border border-gray-100 dark:border-slate-800 p-6 sm:p-10 mb-12">
            {/* Loading State */}
            {isLoadingInit && (
              <div className="text-center py-12">
                <Loader2 className="w-12 h-12 text-yellow-500 animate-spin mx-auto mb-4" />
                <h3 className="text-lg font-bold text-blue-950 dark:text-white">
                  Проверка на статус на участие...
                </h3>
                <p className="text-sm text-gray-500 mt-1">
                  Свързване със сървъра на Ен Такси 6106
                </p>
              </div>
            )}

            {/* Error Banner */}
            {!isLoadingInit && errorMessage && (
              <div className="mb-6 p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-2xl text-red-700 dark:text-red-300 text-sm flex items-start gap-3">
                <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p>{errorMessage}</p>
                </div>
              </div>
            )}

            {/* Status Info Banner */}
            {!isLoadingInit && statusMessage && (
              <div className="mb-6 p-4 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-2xl text-blue-800 dark:text-blue-300 text-sm flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 flex-shrink-0 mt-0.5" />
                <span>{statusMessage}</span>
              </div>
            )}

            {/* Case 0: No phone yet (or invalid phone error from init) -> Phone entry lookup form */}
            {!isLoadingInit && (!activePhone || initData?.status === 'error') && (
              <div>
                <div className="flex items-center gap-3 mb-6">
                  <div className="p-3 bg-yellow-400/20 text-yellow-600 dark:text-yellow-400 rounded-2xl">
                    <Smartphone className="w-7 h-7" />
                  </div>
                  <div>
                    <h2 className="text-xl sm:text-2xl font-black text-blue-950 dark:text-white">
                      Проверка или записване в томболата
                    </h2>
                    <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
                      Въведете мобилния си номер, с който поръчвате такси в приложението или на 042 6106.
                    </p>
                  </div>
                </div>

                <form onSubmit={handlePhoneLookupSubmit} className="space-y-4">
                  <div className="p-4 sm:p-5 bg-gray-50 dark:bg-slate-800/60 rounded-2xl border border-gray-200 dark:border-slate-700">
                    <label className="block text-xs uppercase font-bold text-gray-500 dark:text-gray-400 mb-2">
                      Мобилен номер
                    </label>
                    <input
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="+359 888 123 456"
                      required
                      className="w-full px-4 py-3 bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-xl text-lg font-mono focus:outline-none focus:ring-2 focus:ring-yellow-400"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-yellow-400 via-amber-400 to-yellow-500 hover:from-yellow-300 hover:to-amber-400 text-blue-950 font-black text-lg uppercase tracking-wider shadow-lg transition-all flex items-center justify-center gap-2"
                  >
                    <span>Продължи</span>
                  </button>
                </form>

                {/* If opened without phone and winners are already available from /raffle/check */}
                {checkData?.winners && checkData.winners.length > 0 && (
                  <div className="mt-8 pt-6 border-t border-gray-200 dark:border-slate-800">
                    <h3 className="text-lg font-bold text-blue-950 dark:text-white mb-4 flex items-center gap-2">
                      <Trophy className="w-5 h-5 text-yellow-500" />
                      Изтеглени победители
                    </h3>
                    <div className="space-y-2">
                      {checkData.winners.map((w, idx) => {
                        const info = renderWinnerSummary(w, idx);
                        return (
                          <div
                            key={idx}
                            className="flex items-center justify-between p-3.5 rounded-xl bg-gray-50 dark:bg-slate-800/70 border border-gray-200 dark:border-slate-700"
                          >
                            <span className="font-semibold text-sm text-blue-950 dark:text-white">
                              {info.place ? `${info.place} ` : ''}
                              {info.prize}
                            </span>
                            <span className="font-mono font-bold text-amber-600 dark:text-yellow-400">
                              {info.phoneDisplay}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* VIEW 1: REGISTER (state === 'registration_required') */}
            {!isLoadingInit && view === 'register' && activePhone && (
              <div>
                <div className="flex items-center gap-3 mb-6">
                  <div className="p-3 bg-yellow-400/20 text-yellow-600 dark:text-yellow-400 rounded-2xl">
                    <ShieldCheck className="w-7 h-7" />
                  </div>
                  <div>
                    <h2 className="text-xl sm:text-2xl font-black text-blue-950 dark:text-white">
                      Потвърждение за участие и съгласие
                    </h2>
                    <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
                      Кампания #{activeCampaignId} • Условия версия {effectiveTermsVersion}
                    </p>
                  </div>
                </div>

                <form onSubmit={handleRegister} className="space-y-6">
                  {/* Recognized phone box */}
                  <div className="p-4 sm:p-5 bg-gray-50 dark:bg-slate-800/60 rounded-2xl border border-gray-200 dark:border-slate-700">
                    <label className="block text-xs uppercase font-bold text-gray-500 dark:text-gray-400 mb-1">
                      Мобилен номер за участие в томболата
                    </label>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xl sm:text-2xl font-mono font-bold text-blue-950 dark:text-yellow-400">
                        {displayPhone}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-green-600 dark:text-green-400 font-semibold bg-green-100 dark:bg-green-950/50 px-2.5 py-1 rounded-full">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Потвърден номер
                      </span>
                    </div>
                  </div>

                  {/* Two mandatory consents */}
                  <div className="space-y-4">
                    <div className="p-4 bg-yellow-50/60 dark:bg-yellow-950/20 border border-yellow-200/80 dark:border-yellow-900/50 rounded-2xl transition-colors hover:border-yellow-400">
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={participationConsent}
                          onChange={(e) => setParticipationConsent(e.target.checked)}
                          className="mt-1 w-5 h-5 rounded border-gray-300 text-yellow-500 focus:ring-yellow-400 cursor-pointer"
                        />
                        <span className="text-sm text-gray-800 dark:text-gray-200 leading-relaxed">
                          <strong>1. Съгласие за участие:</strong> Желая да участвам в кампанията{' '}
                          <strong>„Томбола за {CAMPAIGN_CONFIG.prizeName}“</strong> (Кампания #{activeCampaignId}) и
                          приемам{' '}
                          <Link to="/terms" className="text-accent underline font-semibold hover:opacity-80">
                            Общите условия
                          </Link>{' '}
                          (версия {effectiveTermsVersion}).
                        </span>
                      </label>
                    </div>

                    <div className="p-4 bg-yellow-50/60 dark:bg-yellow-950/20 border border-yellow-200/80 dark:border-yellow-900/50 rounded-2xl transition-colors hover:border-yellow-400">
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={phoneUseConsent}
                          onChange={(e) => setPhoneUseConsent(e.target.checked)}
                          className="mt-1 w-5 h-5 rounded border-gray-300 text-yellow-500 focus:ring-yellow-400 cursor-pointer"
                        />
                        <span className="text-sm text-gray-800 dark:text-gray-200 leading-relaxed">
                          <strong>2. Съгласие за обработка на мобилен номер:</strong> Съгласен съм предоставеният
                          мобилен телефонен номер да бъде използван за отчитане на завършените от мен таксиметрови
                          пътувания за целите на томболата и за връзка с мен при спечелване на награда съгласно{' '}
                          <Link to="/privacy" className="text-accent underline font-semibold hover:opacity-80">
                            Политиката за поверителност
                          </Link>
                          .
                        </span>
                      </label>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={
                      isSubmitting ||
                      !participationConsent ||
                      !phoneUseConsent ||
                      initData?.canRegister === false
                    }
                    className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-yellow-400 via-amber-400 to-yellow-500 hover:from-yellow-300 hover:to-amber-400 text-blue-950 font-black text-lg uppercase tracking-wider shadow-lg hover:shadow-yellow-400/20 active:scale-[0.99] transition-all flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-6 h-6 animate-spin" />
                        <span>Записване...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-6 h-6" />
                        <span>Потвърждавам участие в томболата</span>
                      </>
                    )}
                  </button>
                </form>
              </div>
            )}

            {/* VIEW 2: PARTICIPATION (state === 'registered' | 'awaiting_draw') */}
            {!isLoadingInit && view === 'participation' && initData && (
              <div className="text-center py-4 animate-fade-in">
                <div
                  className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center mx-auto mb-5 shadow ${
                    state === 'awaiting_draw'
                      ? 'bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400'
                      : 'bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400'
                  }`}
                >
                  {state === 'awaiting_draw' ? (
                    <Clock className="w-10 h-10 sm:w-12 sm:h-12" />
                  ) : (
                    <CheckCircle2 className="w-10 h-10 sm:w-12 sm:h-12" />
                  )}
                </div>

                <h2 className="text-2xl sm:text-3xl font-extrabold text-blue-950 dark:text-white mb-2">
                  {state === 'awaiting_draw'
                    ? 'Участието е приключило — очаква се теглене'
                    : 'Вие сте активен участник в томболата!'}
                </h2>

                <p className="text-gray-600 dark:text-gray-300 max-w-lg mx-auto text-base sm:text-lg mb-6">
                  {displayPhone && (
                    <>
                      Мобилен номер:{' '}
                      <strong className="text-blue-950 dark:text-yellow-400 font-mono text-xl">
                        {displayPhone}
                      </strong>
                    </>
                  )}
                </p>

                {/* Participation Stats */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg mx-auto mb-6">
                  <div className="p-4 bg-yellow-50 dark:bg-yellow-950/40 rounded-2xl border border-yellow-200 dark:border-yellow-800/80 flex items-center gap-3 text-left">
                    <div className="p-3 bg-yellow-400/20 text-yellow-600 dark:text-yellow-400 rounded-xl">
                      <Ticket className="w-6 h-6" />
                    </div>
                    <div>
                      <span className="text-xs text-gray-500 dark:text-gray-400 uppercase font-semibold">
                        Ваши участия (билети)
                      </span>
                      <p className="text-3xl font-black text-blue-950 dark:text-yellow-400">
                        {initData.entryCount ?? 0}
                      </p>
                    </div>
                  </div>

                  <div className="p-4 bg-gray-50 dark:bg-slate-800/70 rounded-2xl border border-gray-200 dark:border-slate-700 flex items-center gap-3 text-left">
                    <div className="p-3 bg-blue-100 dark:bg-blue-950/60 text-blue-900 dark:text-blue-300 rounded-xl">
                      <CalendarClock className="w-6 h-6" />
                    </div>
                    <div>
                      <span className="text-xs text-gray-500 dark:text-gray-400 uppercase font-semibold">
                        {state === 'awaiting_draw' ? 'Очаквано теглене' : 'Дата на теглене'}
                      </span>
                      <p className="text-sm font-bold text-blue-950 dark:text-white">
                        {formatBgDateTime(initData.drawAtUtc) || 'Скоро'}
                      </p>
                    </div>
                  </div>
                </div>

                {initData.registeredAtUtc && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-6 flex items-center justify-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Регистриран на: {formatBgDateTime(initData.registeredAtUtc)}</span>
                  </p>
                )}

                <div className="p-4 bg-yellow-50 dark:bg-yellow-950/30 rounded-2xl border border-yellow-200 dark:border-yellow-800 max-w-md mx-auto mb-8 text-sm text-yellow-900 dark:text-yellow-200">
                  {state === 'awaiting_draw'
                    ? '⏳ Периодът за трупане на участия приключи. Вашите билети са заключени и очакват официалното теглене.'
                    : '💡 Всяко следващо поръчано и завършено пътуване с такси 6106 автоматично ви добавя +1 участие в томболата!'}
                </div>

                <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3">
                  {state !== 'awaiting_draw' && (
                    <a
                      href="tel:0426106"
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-blue-950 hover:bg-blue-900 text-white font-bold text-base transition shadow-md"
                    >
                      <Car className="w-5 h-5 text-yellow-400" />
                      <span>Поръчай такси 042 6106</span>
                    </a>
                  )}

                  {activePhone && (
                    <button
                      type="button"
                      onClick={() => loadInitState(activePhone)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-full bg-yellow-100 dark:bg-yellow-900/30 hover:bg-yellow-200 dark:hover:bg-yellow-900/50 text-blue-950 dark:text-yellow-300 font-semibold text-sm transition"
                    >
                      <RotateCw className="w-4 h-4" />
                      <span>Обнови статус</span>
                    </button>
                  )}

                  {initData.canUnregister && (
                    <button
                      type="button"
                      onClick={handleUnregister}
                      disabled={isUnregistering}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-full bg-gray-100 dark:bg-slate-800 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 text-gray-600 dark:text-gray-400 font-semibold text-sm transition"
                    >
                      {isUnregistering ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <XCircle className="w-4 h-4" />
                      )}
                      <span>Отмени участие</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* VIEW 3: RESULTS (state === 'drawn') */}
            {!isLoadingInit && view === 'results' && initData && (
              <div className="py-4 animate-fade-in">
                {/* Personal Outcome */}
                {initData.isWinner === true ? (
                  <div className="text-center p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-xl mb-8">
                    <div className="w-16 h-16 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-4">
                      <PartyPopper className="w-9 h-9 text-yellow-300 animate-bounce" />
                    </div>
                    <h2 className="text-2xl sm:text-4xl font-black mb-2">
                      ЧЕСТИТО! ВИЕ ПЕЧЕЛИТЕ!
                    </h2>
                    {displayPhone && (
                      <p className="text-white/90 text-base sm:text-lg mb-4">
                        Номер <strong className="font-mono">{displayPhone}</strong> беше изтеглен в томболата!
                      </p>
                    )}

                    {initData.ownPrizes && initData.ownPrizes.length > 0 && (
                      <div className="max-w-md mx-auto mt-4 space-y-2">
                        {initData.ownPrizes.map((prize, idx) => {
                          const p = renderPrizeLabel(prize, idx);
                          return (
                            <div
                              key={idx}
                              className="p-3.5 rounded-2xl bg-white/15 backdrop-blur border border-white/25 flex items-center justify-center gap-2 font-bold"
                            >
                              <Award className="w-5 h-5 text-yellow-300 flex-shrink-0" />
                              <span>
                                {p.title}
                                {p.subtitle ? ` (${p.subtitle})` : ''}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <p className="mt-5 text-sm text-white/90">
                      Нашият екип ще се свърже с вас на посочения номер за получаване на наградата.
                    </p>
                  </div>
                ) : (
                  <div className="text-center p-6 rounded-3xl bg-gray-50 dark:bg-slate-800/60 border border-gray-200 dark:border-slate-700 mb-8">
                    <div className="w-14 h-14 bg-blue-100 dark:bg-blue-900/40 text-blue-900 dark:text-yellow-400 rounded-full flex items-center justify-center mx-auto mb-3">
                      <Trophy className="w-7 h-7" />
                    </div>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-blue-950 dark:text-white mb-2">
                      Тегленето на томболата приключи!
                    </h2>
                    {initData.isWinner === false && (
                      <p className="text-gray-600 dark:text-gray-300 text-sm sm:text-base max-w-md mx-auto">
                        Благодарим ви за участието{displayPhone ? ` (${displayPhone})` : ''}! Този път вашият номер не беше сред изтеглените.
                      </p>
                    )}
                    {initData.isWinner === null && (
                      <p className="text-gray-600 dark:text-gray-300 text-sm sm:text-base max-w-md mx-auto">
                        Победителите в кампания #{activeCampaignId} са изтеглени и публикувани по-долу.
                      </p>
                    )}
                  </div>
                )}

                {/* Final Draw Metadata & Entry Count */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
                  {initData.isRegistered && (
                    <div className="p-4 bg-yellow-50 dark:bg-yellow-950/30 rounded-2xl border border-yellow-200 dark:border-yellow-800 flex items-center gap-3">
                      <Ticket className="w-6 h-6 text-yellow-600 dark:text-yellow-400 flex-shrink-0" />
                      <div>
                        <span className="text-xs text-gray-500 dark:text-gray-400 uppercase font-semibold">
                          Окончателен брой участия
                        </span>
                        <p className="text-xl font-black text-blue-950 dark:text-yellow-400">
                          {initData.entryCount ?? 0}
                        </p>
                      </div>
                    </div>
                  )}
                  {initData.completedAtUtc && (
                    <div className="p-4 bg-gray-50 dark:bg-slate-800/60 rounded-2xl border border-gray-200 dark:border-slate-700 flex items-center gap-3">
                      <Clock className="w-6 h-6 text-blue-900 dark:text-blue-300 flex-shrink-0" />
                      <div>
                        <span className="text-xs text-gray-500 dark:text-gray-400 uppercase font-semibold">
                          Тегленето е извършено на
                        </span>
                        <p className="text-sm font-bold text-blue-950 dark:text-white">
                          {formatBgDateTime(initData.completedAtUtc)}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Public List of Winners */}
                <div>
                  <h3 className="text-lg sm:text-xl font-extrabold text-blue-950 dark:text-white mb-4 flex items-center gap-2">
                    <Trophy className="w-5 h-5 text-yellow-500" />
                    Списък на печелившите
                  </h3>

                  {initData.winners && initData.winners.length > 0 ? (
                    <div className="space-y-3">
                      {initData.winners.map((winner, idx) => {
                        const info = renderWinnerSummary(winner, idx);
                        return (
                          <div
                            key={idx}
                            className="flex flex-wrap items-center justify-between gap-2 p-4 rounded-2xl bg-gradient-to-r from-yellow-50 to-amber-50/50 dark:from-slate-800 dark:to-slate-800/60 border border-yellow-200 dark:border-yellow-500/30"
                          >
                            <div className="flex items-center gap-3">
                              <span className="w-8 h-8 rounded-full bg-yellow-400 text-blue-950 font-black text-sm flex items-center justify-center">
                                {info.place || `#${idx + 1}`}
                              </span>
                              <span className="font-bold text-blue-950 dark:text-white">
                                {info.prize}
                              </span>
                            </div>
                            <span className="font-mono font-extrabold text-lg text-amber-700 dark:text-yellow-400">
                              {info.phoneDisplay}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                      Списъкът с победители ще бъде показан тук след публикуването му.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* VIEW 4: MESSAGE (not_started | registration_closed | cancelled | unavailable) */}
            {!isLoadingInit && view === 'message' && initData && (() => {
              const info = getMessageStateInfo(state, initData);
              const IconComp = info.icon;
              return (
                <div className="text-center py-8 animate-fade-in">
                  <div
                    className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center mx-auto mb-5 shadow ${info.iconClass}`}
                  >
                    <IconComp className="w-9 h-9 sm:w-11 sm:h-11" />
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-blue-950 dark:text-white mb-3">
                    {info.title}
                  </h2>
                  <p className="text-gray-600 dark:text-gray-300 max-w-lg mx-auto text-base mb-6 leading-relaxed">
                    {info.description}
                  </p>

                  {(info.startsAt || info.endsAt || info.drawAt) && (
                    <div className="inline-flex flex-col sm:flex-row gap-3 text-xs sm:text-sm text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-slate-800/70 px-5 py-3.5 rounded-2xl border border-gray-200 dark:border-slate-700 mb-6">
                      {info.startsAt && (
                        <span>
                          <strong>Начало:</strong> {info.startsAt}
                        </span>
                      )}
                      {info.endsAt && (
                        <span>
                          <strong>Край:</strong> {info.endsAt}
                        </span>
                      )}
                      {info.drawAt && (
                        <span>
                          <strong>Теглене:</strong> {info.drawAt}
                        </span>
                      )}
                    </div>
                  )}

                  <div>
                    <Link
                      to="/"
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-blue-950 hover:bg-blue-900 text-white font-bold text-sm transition shadow-md"
                    >
                      Към началната страница
                    </Link>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Optional Live Draw Drum when explicitly requested (?draw=1) */}
          {showDrumOverride && (
            <div className="mb-14">
              <RaffleDrum campaignId={activeCampaignId} />
            </div>
          )}

          {/* Rules and FAQ */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-gray-100 dark:border-slate-800 shadow-md">
            <h3 className="text-xl font-extrabold text-blue-950 dark:text-white mb-4 flex items-center gap-2">
              <Trophy className="w-5 h-5 text-yellow-500" />
              Правила на томболата
            </h3>
            <ul className="space-y-3 text-sm text-gray-600 dark:text-gray-300">
              <li className="flex items-start gap-2">
                <span className="font-bold text-yellow-500">1.</span>
                <span>
                  Всяко поръчано и успешно завършено пътуване с Ен Такси 6106 през мобилното приложение или на 042 6106
                  носи 1 участие.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-yellow-500">2.</span>
                <span>
                  Няма ограничение за броя участия на един клиент – повече пътувания = по-голям шанс за печалба.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-yellow-500">3.</span>
                <span>
                  Победителят ще бъде изтеглен след края на кампанията и обявен на тази страница.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-yellow-500">4.</span>
                <span>
                  С печелившия ще се свърже екипът на Ен Такси 6106 на посочения телефонен номер за връчване на наградата.
                </span>
              </li>
            </ul>
          </div>
        </div>
      </main>
    </>
  );
}
