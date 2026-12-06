import { useEffect, useState } from 'react';
import SEO from '../components/SEO';
import RaffleDrum from '../components/RaffleDrum';
import { loadDrawSession, logoutSession, shuffleSession } from '../lib/drawSessionApi';
import type { DrawSession } from '../lib/drawSessionApi';
import { useTheme } from '../lib/ThemeContext';
import logo from '../assets/logo.svg';
import logoDark from '../assets/logoDark.svg';

export default function RaffleDrawPage() {
  const { theme } = useTheme();
  const [session, setSession] = useState<DrawSession | null>(null);
  const [csrf, setCsrf] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [roundFinished, setRoundFinished] = useState(false);
  const [results, setResults] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    setLoading(true); setError('');
    try {
      const data = await loadDrawSession();
      setSession(data.session); setCsrf(data.csrfToken); setRoundFinished(false);
    } catch (e) { setSession(null); setError(e instanceof Error ? e.message : 'Отворете страницата от Monitor.'); }
    finally { setLoading(false); }
  };
  useEffect(() => {
    let active = true;
    loadDrawSession().then(data => {
      if (active) { setSession(data.session); setCsrf(data.csrfToken); }
    }).catch(e => {
      if (active) setError(e instanceof Error ? e.message : 'Отворете страницата от Monitor.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const round = session?.rounds.find(r => r.state === 'pending' || r.state === 'nominated');
  const showResult = async (requestId: string) => {
    setBusy(true); setError('');
    try {
      const result = await shuffleSession(csrf, requestId);
      if (result.state === 'round_completed' && result.winnerPhoneNumber)
        setResults(current => ({ ...current, [requestId]: result.winnerPhoneNumber! }));
    } catch (e) { setError(e instanceof Error ? e.message : 'Неуспешна проверка.'); }
    finally { setBusy(false); }
  };
  const logout = async () => {
    setBusy(true);
    try { await logoutSession(csrf); setSession(null); setError('Сесията е затворена. Отворете отново от Monitor.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Неуспешен изход.'); }
    finally { setBusy(false); }
  };
  return <>
    <SEO title="Защитено теглене | Ен Такси 6106" description="Теглене на клиентската томбола." canonicalUrl="https://6106.bg/tombola/draw" />
    <main className="min-h-screen py-8 bg-[#FED500] dark:bg-slate-950 flex justify-center">
      <div className="max-w-3xl w-full px-4">
        <img src={theme === 'dark' ? logoDark : logo} alt="Ен Такси 6106" className="h-10 mx-auto mb-6" />
        {loading && <p role="status">Проверка на защитената сесия…</p>}
        {error && <p role="alert" className="bg-white text-red-800 rounded p-4 mb-4">{error}</p>}
        {!loading && session && <>
          <h1 className="text-center text-3xl font-black mb-4">{session.campaignName}</h1>
          <p className="text-center mb-4">Кампания #{session.campaignId} · Сесия до {new Date(session.expiresAtUtc).toLocaleTimeString('bg-BG')}</p>
          {round && !session.campaignCompleted ? <>
            <h2 className="text-center text-2xl font-bold mb-4">Награда: {round.prizeName}</h2>
            <RaffleDrum key={round.requestId} campaignId={session.campaignId} demoMode={false}
              sessionRound={round} csrfToken={csrf} onRoundFinished={phone => { setRoundFinished(true); setResults(current => ({ ...current, [round.requestId]: phone })); }}
              onCampaignCompleted={() => { void refresh(); }} />
            {roundFinished && <button className="mt-4 p-4 bg-white rounded font-bold" onClick={() => { void refresh(); }}>Продължи към следващата награда / резултати</button>}
          </> : <p className="text-center text-2xl font-bold my-6">Тегленето е приключило.</p>}
          <ul className="my-6 space-y-3">
            {session.rounds.map(r => <li key={r.requestId} className="bg-white text-slate-900 rounded p-3">
              <strong>{r.prizeName}</strong> — {({ pending: 'Предстои', nominated: 'Номиниран победител', completed: 'Изтеглена', unallocated: 'Неразпределена' })[roundFinished && r.requestId === round?.requestId ? 'completed' : r.state]}
              {results[r.requestId] && <span className="ml-2 font-bold">{results[r.requestId]}</span>}
              {r.state === 'completed' && !results[r.requestId] && <button disabled={busy} onClick={() => { void showResult(r.requestId); }} className="ml-3 underline">Покажи печелившия</button>}
            </li>)}
          </ul>
          <button disabled={busy} onClick={() => { void logout(); }} className="p-3 bg-white text-slate-900 rounded">Затвори сесията</button>
        </>}
      </div>
    </main>
  </>;
}
