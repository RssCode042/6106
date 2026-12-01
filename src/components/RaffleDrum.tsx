import { useState, useEffect, useRef } from 'react';
import { Gift, Sparkles, Trophy, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { drawRaffleWinner } from '../lib/raffleApi';

interface RaffleDrumProps {
  campaignId?: number | null;
  authToken?: string | null;
  onWinnerSelected?: (winner: { phone: string; name?: string }) => void;
}

// Demo fallback entries when drum spins
const DEMO_PARTICIPANTS = [
  { phone: '0887•••412', name: 'Билет #104' },
  { phone: '0898•••931', name: 'Билет #189' },
  { phone: '0879•••520', name: 'Билет #234' },
  { phone: '0885•••764', name: 'Билет #312' },
  { phone: '0894•••118', name: 'Билет #441' },
  { phone: '0878•••635', name: 'Билет #520' },
  { phone: '0889•••892', name: 'Билет #603' },
  { phone: '0896•••347', name: 'Билет #715' },
  { phone: '0877•••901', name: 'Билет #829' },
  { phone: '0883•••156', name: 'Билет #942' },
];

export default function RaffleDrum({ campaignId, authToken, onWinnerSelected }: RaffleDrumProps) {
  const [isSpinning, setIsSpinning] = useState(false);
  const [winner, setWinner] = useState<{ phone: string; name?: string } | null>(null);
  const [currentDisplay, setCurrentDisplay] = useState('••••••••••');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [serverError, setServerError] = useState<string | null>(null);
  const intervalRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Simple web audio synthesized click / fanfare sound
  const playBeep = (freq: number, duration: number) => {
    if (!soundEnabled || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {
      // Audio not supported or blocked by user gesture
    }
  };

  const startSpin = async () => {
    if (isSpinning) return;
    setIsSpinning(true);
    setWinner(null);
    setServerError(null);

    // Call /raffle/draw on the API in parallel with visual spin
    const apiPromise = drawRaffleWinner({
      campaignId: campaignId ?? undefined,
      bearerToken: authToken || undefined,
      duration: 5,
    });

    let speed = 40;
    let elapsed = 0;
    const totalDuration = 5000; // 5 seconds spin

    const spinStep = () => {
      const randomIndex = Math.floor(Math.random() * DEMO_PARTICIPANTS.length);
      const randomEntry = DEMO_PARTICIPANTS[randomIndex];
      setCurrentDisplay(randomEntry.phone);
      playBeep(450 + Math.random() * 200, 0.05);

      elapsed += speed;

      // Slow down towards the end (ease-out slot machine feel)
      if (elapsed > totalDuration * 0.65) {
        speed += 28;
      } else if (elapsed > totalDuration * 0.4) {
        speed += 14;
      }

      if (elapsed < totalDuration) {
        intervalRef.current = setTimeout(spinStep, speed);
      } else {
        // Conclude drawing with API result or fallback
        apiPromise.then((result) => {
          if (result.success && result.winner) {
            const finalWinner = { phone: result.winner, name: `Победител в кампания #${result.campaignId || campaignId || 1}` };
            setCurrentDisplay(result.winner);
            setWinner(finalWinner);
            if (onWinnerSelected) onWinnerSelected(finalWinner);
          } else {
            const fallback = DEMO_PARTICIPANTS[Math.floor(Math.random() * DEMO_PARTICIPANTS.length)];
            setCurrentDisplay(fallback.phone);
            setWinner(fallback);
            if (onWinnerSelected) onWinnerSelected(fallback);
            if (!result.success && result.message) {
              setServerError(result.message);
            }
          }
          setIsSpinning(false);

          // Fanfare
          setTimeout(() => playBeep(523.25, 0.15), 50);
          setTimeout(() => playBeep(659.25, 0.15), 200);
          setTimeout(() => playBeep(783.99, 0.35), 350);
        });
      }
    };

    intervalRef.current = setTimeout(spinStep, speed);
  };

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearTimeout(intervalRef.current);
    };
  }, []);

  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-b from-blue-950 via-slate-900 to-black p-6 md:p-10 border-4 border-yellow-400/80 shadow-2xl text-center text-white">
      {/* Glow decorative orbs */}
      <div className="absolute -top-12 -left-12 w-40 h-40 bg-yellow-400/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-12 -right-12 w-40 h-40 bg-amber-500/20 rounded-full blur-3xl pointer-events-none" />

      {/* Header of drum */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2 text-yellow-400 font-bold uppercase tracking-wider text-xs md:text-sm">
          <Trophy className="w-5 h-5 animate-bounce" />
          <span>Жребий на късмета {campaignId ? `(Кампания #${campaignId})` : ''}</span>
        </div>
        <button
          type="button"
          onClick={() => setSoundEnabled(!soundEnabled)}
          className="text-gray-400 hover:text-yellow-400 transition-colors p-2 rounded-full hover:bg-white/5"
          title={soundEnabled ? 'Изключи звук' : 'Включи звук'}
        >
          {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
        </button>
      </div>

      <h3 className="text-2xl md:text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-yellow-200 via-yellow-400 to-amber-500 mb-2">
        Дигитален барабан с номера
      </h3>
      <p className="text-gray-300 text-sm md:text-base max-w-md mx-auto mb-8">
        Всяко завършено пътуване добавя номер в жребия. Натиснете бутона за старт на тегленето!
      </p>

      {/* The Drum Display */}
      <div className="relative mx-auto max-w-lg mb-8">
        <div className="absolute -inset-1 rounded-2xl bg-gradient-to-r from-yellow-500 via-amber-300 to-yellow-600 blur opacity-75 animate-pulse" />
        <div className="relative bg-slate-950/90 rounded-2xl border-2 border-yellow-400 p-6 shadow-inner flex flex-col items-center justify-center min-h-[140px]">
          <span className="text-xs uppercase tracking-widest text-yellow-400/80 mb-2 font-mono">
            {isSpinning ? 'ВЪРТЕНЕ НА БАРАБАНА (POST /raffle/draw)...' : winner ? 'ПЕЧЕЛИВШ НОМЕР:' : 'ГОТОВНОСТ ЗА ТЕГЛЕНЕ'}
          </span>
          <div className="text-3xl sm:text-5xl md:text-6xl font-mono font-extrabold tracking-wider text-yellow-300 drop-shadow-[0_2px_15px_rgba(250,204,21,0.5)]">
            {currentDisplay}
          </div>
          {winner && (
            <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-yellow-400/20 text-yellow-300 text-xs font-semibold border border-yellow-400/40 animate-fade-in">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Честито на печелившия!</span>
            </div>
          )}
        </div>
      </div>

      {serverError && (
        <p className="text-red-400 text-xs mb-4">
          Забележка от сървъра: {serverError}
        </p>
      )}

      {/* Spin Button */}
      <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
        <button
          type="button"
          onClick={startSpin}
          disabled={isSpinning}
          className={`w-full sm:w-auto px-8 py-4 rounded-full font-black text-lg shadow-xl uppercase tracking-wide transition-all transform flex items-center justify-center gap-3 ${
            isSpinning
              ? 'bg-gray-600 text-gray-300 cursor-not-allowed scale-95'
              : 'bg-gradient-to-r from-yellow-400 via-amber-400 to-yellow-500 hover:from-yellow-300 hover:to-amber-400 text-blue-950 hover:scale-105 active:scale-95 shadow-yellow-500/30'
          }`}
        >
          {isSpinning ? (
            <>
              <RotateCcw className="w-6 h-6 animate-spin" />
              <span>Тегли се...</span>
            </>
          ) : (
            <>
              <Gift className="w-6 h-6" />
              <span>{winner ? 'Ново теглене' : 'Изтегли печеливш'}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
