import { useState, useEffect, useRef, useCallback } from 'react';
import { Gift, Sparkles, Trophy, Shuffle, Volume2, VolumeX, Loader2 } from 'lucide-react';
import { drawRaffleWinner, shuffleRaffle } from '../lib/raffleApi';

interface RaffleDrumProps {
  campaignId?: number | null;
  authToken?: string | null;
  demoMode?: boolean;
  onWinnerSelected?: (winner: { phone: string; name?: string }) => void;
}

const FALLBACK_NUMBERS = [
  '0887•••412',
  '0898•••931',
  '0879•••520',
  '0885•••764',
  '0894•••118',
  '0878•••635',
  '0889•••892',
  '0896•••347',
  '0877•••901',
  '0883•••156',
  '0895•••284',
  '0886•••709',
];

const CELEBRATION_COLORS = ['#FED500', '#00ADAD', '#FFFFFF', '#FF3B6B', '#38BDF8', '#22C55E', '#F97316'];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  decay: number;
  gravity: number;
  rotation: number;
  rotSpeed: number;
  kind: 'confetti' | 'spark';
}

export default function RaffleDrum({
  campaignId,
  authToken,
  demoMode = true,
  onWinnerSelected,
}: RaffleDrumProps) {
  const [isShuffling, setIsShuffling] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const [winner, setWinner] = useState<{ phone: string; name?: string } | null>(null);
  const [currentDisplay, setCurrentDisplay] = useState('••••••••••');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverMessage, setServerMessage] = useState<string | null>(null);
  const [poolNumbers, setPoolNumbers] = useState<string[]>(FALLBACK_NUMBERS);

  const shuffleIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const decelTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const poolRef = useRef<string[]>(FALLBACK_NUMBERS);
  const poolIndexRef = useRef<number>(0);
  const nominatedWinnerRef = useRef<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    poolRef.current = poolNumbers;
  }, [poolNumbers]);

  const getAudioCtx = useCallback((): AudioContext | null => {
    if (!soundEnabled || typeof window === 'undefined') return null;
    try {
      if (!audioCtxRef.current) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, [soundEnabled]);

  const playBeep = useCallback(
    (freq: number, duration: number, volume = 0.08) => {
      const ctx = getAudioCtx();
      if (!ctx) return;
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        gain.gain.setValueAtTime(volume, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + duration);
      } catch {
        // ignore audio errors
      }
    },
    [getAudioCtx]
  );

  // Synthesize triumphant fanfare + applause + firework pops
  const playVictoryCelebrationSound = useCallback(() => {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    try {
      // 1. Triumphant Brass-style Fanfare (C5 - E5 - G5 - C6)
      const notes = [
        { freq: 523.25, start: 0.0, dur: 0.18 },
        { freq: 659.25, start: 0.14, dur: 0.18 },
        { freq: 783.99, start: 0.28, dur: 0.18 },
        { freq: 1046.5, start: 0.44, dur: 0.85 },
        { freq: 523.25, start: 0.44, dur: 0.85 },
        { freq: 783.99, start: 0.44, dur: 0.85 },
      ];

      notes.forEach((n) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2200, now + n.start);

        osc.frequency.setValueAtTime(n.freq, now + n.start);
        gain.gain.setValueAtTime(0.001, now + n.start);
        gain.gain.linearRampToValueAtTime(0.09, now + n.start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + n.start);
        osc.stop(now + n.start + n.dur + 0.02);
      });

      // 2. Synthesized Crowd Applause (3.5 seconds of filtered noise + individual claps)
      const applauseDuration = 3.5;
      const sampleRate = ctx.sampleRate;
      const bufferSize = Math.floor(sampleRate * applauseDuration);
      const noiseBuffer = ctx.createBuffer(1, bufferSize, sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      const whiteNoise = ctx.createBufferSource();
      whiteNoise.buffer = noiseBuffer;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.setValueAtTime(1250, now);
      bandpass.Q.setValueAtTime(0.7, now);

      const applauseGain = ctx.createGain();
      applauseGain.gain.setValueAtTime(0.001, now + 0.3);
      applauseGain.gain.linearRampToValueAtTime(0.16, now + 0.75);
      applauseGain.gain.setValueAtTime(0.15, now + 2.2);
      applauseGain.gain.exponentialRampToValueAtTime(0.001, now + applauseDuration);

      whiteNoise.connect(bandpass);
      bandpass.connect(applauseGain);
      applauseGain.connect(ctx.destination);
      whiteNoise.start(now + 0.3);
      whiteNoise.stop(now + applauseDuration);

      // 3. Firework burst pops
      [0.45, 1.05, 1.65].forEach((offset) => {
        const popBuf = ctx.createBuffer(1, Math.floor(sampleRate * 0.25), sampleRate);
        const popData = popBuf.getChannelData(0);
        for (let i = 0; i < popData.length; i++) {
          popData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * 0.04));
        }
        const popSrc = ctx.createBufferSource();
        popSrc.buffer = popBuf;
        const popFilter = ctx.createBiquadFilter();
        popFilter.type = 'lowpass';
        popFilter.frequency.setValueAtTime(650, now + offset);
        const popGain = ctx.createGain();
        popGain.gain.setValueAtTime(0.28, now + offset);
        popSrc.connect(popFilter);
        popFilter.connect(popGain);
        popGain.connect(ctx.destination);
        popSrc.start(now + offset);
      });
    } catch {
      // ignore audio errors
    }
  }, [getAudioCtx]);

  // Launch Canvas Confetti + Fireworks Animation
  const launchCelebrationCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
    }

    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width || 700;
    canvas.height = rect.height || 500;
    const W = canvas.width;
    const H = canvas.height;

    const particles: Particle[] = [];

    // Confetti cannons from bottom-left & bottom-right
    const spawnConfettiBurst = (originX: number, originY: number, dirX: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI / 2 + dirX * (0.2 + Math.random() * 0.65);
        const speed = 6 + Math.random() * 9;
        particles.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 2,
          size: 5 + Math.random() * 6,
          color: CELEBRATION_COLORS[Math.floor(Math.random() * CELEBRATION_COLORS.length)],
          alpha: 1,
          decay: 0.004 + Math.random() * 0.004,
          gravity: 0.18,
          rotation: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 0.25,
          kind: 'confetti',
        });
      }
    };

    // Firework radial burst
    const spawnFirework = (cx: number, cy: number, color?: string) => {
      const baseColor =
        color || CELEBRATION_COLORS[Math.floor(Math.random() * CELEBRATION_COLORS.length)];
      const count = 48;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.15;
        const speed = 2.2 + Math.random() * 5.2;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 2.5 + Math.random() * 2.5,
          color: Math.random() > 0.3 ? baseColor : '#FFFFFF',
          alpha: 1,
          decay: 0.015 + Math.random() * 0.012,
          gravity: 0.06,
          rotation: 0,
          rotSpeed: 0,
          kind: 'spark',
        });
      }
    };

    // Initial confetti bursts + staggered fireworks
    spawnConfettiBurst(20, H - 10, 1, 75);
    spawnConfettiBurst(W - 20, H - 10, -1, 75);
    spawnFirework(W * 0.25, H * 0.28, '#FED500');
    setTimeout(() => spawnFirework(W * 0.75, H * 0.24, '#00ADAD'), 450);
    setTimeout(() => spawnFirework(W * 0.5, H * 0.18, '#FF3B6B'), 950);
    setTimeout(() => {
      spawnConfettiBurst(W * 0.5, 0, 0, 50);
    }, 650);

    const animate = () => {
      ctx.clearRect(0, 0, W, H);

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.vx *= 0.99;
        p.rotation += p.rotSpeed;
        p.alpha -= p.decay;

        if (p.alpha <= 0 || p.y > H + 30) {
          particles.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);

        if (p.kind === 'confetti') {
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size * 0.55);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.shadowBlur = 10;
          ctx.shadowColor = p.color;
          ctx.fill();
        }
        ctx.restore();
      }

      if (particles.length > 0) {
        animFrameRef.current = requestAnimationFrame(animate);
      } else {
        ctx.clearRect(0, 0, W, H);
        animFrameRef.current = null;
      }
    };

    animFrameRef.current = requestAnimationFrame(animate);
  }, []);

  const stopTimers = () => {
    if (shuffleIntervalRef.current) {
      clearInterval(shuffleIntervalRef.current);
      shuffleIntervalRef.current = null;
    }
    if (decelTimeoutRef.current) {
      clearTimeout(decelTimeoutRef.current);
      decelTimeoutRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopTimers();
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, []);

  // Button 1: Разбъркай — команда #1 (взима масив от номера + номиниран победител) и върти циклично на бързи обороти
  const handleShuffle = async () => {
    if (isDrawing) return;

    stopTimers();
    setWinner(null);
    setServerError(null);
    setServerMessage(null);
    poolIndexRef.current = 0;

    if (demoMode) {
      const demoWinner = poolRef.current[Math.floor(Math.random() * poolRef.current.length)];
      nominatedWinnerRef.current = demoWinner;
      setIsShuffling(true);

      shuffleIntervalRef.current = setInterval(() => {
        const list = poolRef.current;
        const entry = list[poolIndexRef.current % list.length];
        poolIndexRef.current = (poolIndexRef.current + 1) % list.length;
        setCurrentDisplay(entry);
        playBeep(460 + Math.random() * 180, 0.04);
      }, 55);
      return;
    }

    setIsShuffling(true);
    const res = await shuffleRaffle({
      campaignId: campaignId ?? undefined,
      bearerToken: authToken || undefined,
    });

    if (res.success && res.numbers.length > 0) {
      poolRef.current = res.numbers;
      setPoolNumbers(res.numbers);
    }
    if (res.nominatedWinner) {
      nominatedWinnerRef.current = res.nominatedWinner;
    }

    shuffleIntervalRef.current = setInterval(() => {
      const list = poolRef.current;
      const entry = list[poolIndexRef.current % list.length];
      poolIndexRef.current = (poolIndexRef.current + 1) % list.length;
      setCurrentDisplay(entry);
      playBeep(460 + Math.random() * 180, 0.04);
    }, 55);
  };

  // Button 2: Изтегли печеливш — спира джуркането, показва победителя и праща команда #2 за край на тегленето
  const handleDrawWinner = async () => {
    if (isDrawing) return;

    setIsDrawing(true);
    setServerError(null);
    setServerMessage(null);

    if (shuffleIntervalRef.current) {
      clearInterval(shuffleIntervalRef.current);
      shuffleIntervalRef.current = null;
    }

    const finalizePromise = demoMode
      ? Promise.resolve({
          status: 'success' as const,
          success: true,
          campaignId: campaignId ?? 1,
          winner:
            nominatedWinnerRef.current ||
            poolRef.current[Math.floor(Math.random() * poolRef.current.length)],
          message: 'Демо теглене (без заявка към сървъра)',
        })
      : drawRaffleWinner({
          campaignId: campaignId ?? undefined,
          bearerToken: authToken || undefined,
          duration: 2,
        });

    let speed = 75;
    let elapsed = 0;
    const decelDuration = 1600;

    const decelerate = () => {
      const list = poolRef.current;
      const entry = list[poolIndexRef.current % list.length];
      poolIndexRef.current = (poolIndexRef.current + 1) % list.length;
      setCurrentDisplay(entry);
      playBeep(420 + Math.random() * 120, 0.05);

      elapsed += speed;
      speed += 35;

      if (elapsed < decelDuration) {
        decelTimeoutRef.current = setTimeout(decelerate, speed);
      } else {
        finalizePromise.then((result) => {
          setIsShuffling(false);
          setIsDrawing(false);

          const chosenWinner = nominatedWinnerRef.current || result.winner;
          if (result.success && chosenWinner) {
            const finalWinner = {
              phone: chosenWinner,
              name: `Победител в кампания #${result.campaignId || campaignId || 1}`,
            };
            setCurrentDisplay(chosenWinner);
            setWinner(finalWinner);
            if (result.message) setServerMessage(result.message);
            if (onWinnerSelected) onWinnerSelected(finalWinner);

            launchCelebrationCanvas();
            playVictoryCelebrationSound();
          } else {
            setCurrentDisplay('••••••••••');
            setServerError(result.message || 'Не беше получен печеливш номер от сървъра.');
          }
        });
      }
    };

    decelTimeoutRef.current = setTimeout(decelerate, speed);
  };

  return (
    <div className="relative overflow-hidden rounded-lg bg-gradient-to-b from-[#2A3182] via-slate-900 to-black p-6 md:p-10 border-4 border-[#FED500] shadow-2xl text-center text-white">
      {/* Confetti & Fireworks Canvas Overlay */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none z-20"
      />

      {/* Glow decorative orbs */}
      <div className="absolute -top-12 -left-12 w-40 h-40 bg-[#FED500]/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-12 -right-12 w-40 h-40 bg-[#FED500]/15 rounded-full blur-3xl pointer-events-none" />

      {/* Header of drum */}
      <div className="relative z-10 flex items-center justify-between mb-6">
        <div className="flex items-center gap-2 text-[#FED500] font-bold uppercase tracking-wider text-xs md:text-sm">
          <Trophy className="w-5 h-5" />
          <span>Жребий на късмета {campaignId ? `(Кампания #${campaignId})` : ''}</span>
        </div>
        <button
          type="button"
          onClick={() => setSoundEnabled(!soundEnabled)}
          className="text-gray-300 hover:text-[#FED500] transition-colors p-2 rounded-lg hover:bg-white/5"
          title={soundEnabled ? 'Изключи звук' : 'Включи звук'}
        >
          {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
        </button>
      </div>

      <h3 className="relative z-10 text-2xl md:text-3xl font-black text-[#FED500] mb-2">
        Официално теглене на победител
      </h3>
      <p className="relative z-10 text-gray-300 text-sm md:text-base max-w-md mx-auto mb-8">
        Натиснете „Разбъркай“ за стартиране на барабана, след което „Изтегли печеливш“ за избор на победителя.
      </p>

      {/* The Drum Display */}
      <div className="relative z-10 mx-auto max-w-lg mb-8">
        <div
          className={`absolute -inset-1 rounded-lg bg-[#FED500] blur transition-opacity duration-500 ${
            winner ? 'opacity-90 animate-pulse' : 'opacity-45 animate-pulse'
          }`}
        />
        <div
          className={`relative bg-slate-950/95 rounded-lg border-2 border-[#FED500] p-6 shadow-inner flex flex-col items-center justify-center min-h-[160px] transition-transform duration-500 ${
            winner ? 'scale-[1.03]' : ''
          }`}
        >
          <span className="text-xs uppercase tracking-widest text-[#FED500]/80 mb-2 font-mono">
            {isDrawing
              ? 'ИЗТЕГЛЯНЕ НА ПЕЧЕЛИВШ...'
              : isShuffling
                ? 'РАЗБЪРКВАНЕ НА НОМЕРАТА...'
                : winner
                  ? '🏆 ПЕЧЕЛИВШ НОМЕР 🏆'
                  : 'ГОТОВНОСТ ЗА ТЕГЛЕНЕ'}
          </span>
          <div
            className={`text-3xl sm:text-5xl md:text-6xl font-mono font-extrabold tracking-wider text-[#FED500] drop-shadow-[0_2px_18px_rgba(254,213,0,0.6)] transition-all duration-300 ${
              winner ? 'scale-105' : ''
            }`}
          >
            {currentDisplay}
          </div>
          {winner && (
            <div className="mt-4 inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#FED500] text-[#2A3182] text-xs sm:text-sm font-black uppercase tracking-wide shadow-lg animate-bounce">
              <Sparkles className="w-4 h-4" />
              <span>Честито на печелившия!</span>
              <Sparkles className="w-4 h-4" />
            </div>
          )}
        </div>
      </div>

      {serverMessage && (
        <p className="relative z-10 text-emerald-300 text-xs sm:text-sm mb-4 font-medium">
          {serverMessage}
        </p>
      )}

      {serverError && (
        <p className="relative z-10 text-red-400 text-xs sm:text-sm mb-4 font-medium">
          Грешка от сървъра: {serverError}
        </p>
      )}

      {/* Two Action Buttons: Разбъркай & Изтегли печеливш */}
      <div className="relative z-10 flex flex-col sm:flex-row items-center justify-center gap-4">
        <button
          type="button"
          onClick={handleShuffle}
          disabled={isDrawing}
          className={`w-full sm:w-auto px-7 py-4 rounded-lg font-black text-base uppercase tracking-wide transition-all flex items-center justify-center gap-2.5 border-2 ${
            isDrawing
              ? 'border-gray-600 bg-gray-700 text-gray-400 cursor-not-allowed'
              : isShuffling
                ? 'border-[#FED500] bg-[#FED500]/20 text-[#FED500] hover:bg-[#FED500]/30'
                : 'border-[#FED500] bg-transparent text-[#FED500] hover:bg-[#FED500]/15 active:scale-95'
          }`}
        >
          <Shuffle className={`w-5 h-5 ${isShuffling && !isDrawing ? 'animate-spin' : ''}`} />
          <span>Разбъркай</span>
        </button>

        <button
          type="button"
          onClick={handleDrawWinner}
          disabled={isDrawing}
          className={`w-full sm:w-auto px-8 py-4 rounded-lg font-black text-base uppercase tracking-wide shadow-xl transition-all flex items-center justify-center gap-2.5 ${
            isDrawing
              ? 'bg-gray-600 text-gray-300 cursor-not-allowed scale-95'
              : 'bg-[#FED500] hover:brightness-95 text-[#2A3182] hover:scale-105 active:scale-95'
          }`}
        >
          {isDrawing ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Изтегляне...</span>
            </>
          ) : (
            <>
              <Gift className="w-5 h-5" />
              <span>Изтегли печеливш</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
