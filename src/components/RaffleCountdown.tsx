import { useState, useEffect } from 'react';
import { Clock } from 'lucide-react';

interface CountdownProps {
  targetDate?: string | null;
  remainingSeconds?: number | null;
  label?: string;
  endedText?: string;
  showZeroWhenEnded?: boolean;
  onEnd?: () => void;
}

export default function RaffleCountdown({
  targetDate,
  remainingSeconds,
  label = 'Оставащо време до края на кампанията',
  endedText = 'Очаква се теглене',
  showZeroWhenEnded = false,
  onEnd,
}: CountdownProps) {
  const [secondsLeft, setSecondsLeft] = useState<number>(() => {
    if (typeof remainingSeconds === 'number') {
      return Math.max(0, Math.floor(remainingSeconds));
    }
    if (targetDate) {
      return Math.max(0, Math.floor((new Date(targetDate).getTime() - Date.now()) / 1000));
    }
    return 0;
  });

  useEffect(() => {
    let deadlineMs: number;

    if (typeof remainingSeconds === 'number') {
      deadlineMs = Date.now() + Math.max(0, remainingSeconds) * 1000;
    } else if (targetDate) {
      deadlineMs = new Date(targetDate).getTime();
    } else {
      setSecondsLeft(0);
      return;
    }

    let endedNotified = false;

    const updateTick = () => {
      const diffSec = Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000));
      setSecondsLeft(diffSec);
      if (diffSec === 0 && !endedNotified) {
        endedNotified = true;
        if (onEnd) onEnd();
      }
    };

    updateTick();
    const timer = setInterval(updateTick, 1000);
    return () => clearInterval(timer);
  }, [targetDate, remainingSeconds, onEnd]);

  if (secondsLeft <= 0 && !showZeroWhenEnded) {
    return (
      <div className="flex justify-center">
        <div className="inline-flex items-center gap-2.5 bg-amber-500/15 dark:bg-amber-400/15 text-amber-900 dark:text-amber-300 font-bold px-6 py-3.5 rounded-lg shadow-sm border border-amber-400/50">
          <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 animate-pulse" />
          <span>{endedText}</span>
        </div>
      </div>
    );
  }

  const days = Math.floor(secondsLeft / (60 * 60 * 24));
  const hours = Math.floor((secondsLeft / (60 * 60)) % 24);
  const minutes = Math.floor((secondsLeft / 60) % 60);
  const seconds = Math.floor(secondsLeft % 60);

  const timeBlocks = [
    { label: 'Дни', value: days },
    { label: 'Часа', value: hours },
    { label: 'Минути', value: minutes },
    { label: 'Секунди', value: seconds },
  ];

  return (
    <div className="flex flex-col items-center">
      <div className="flex items-center gap-2 text-xs md:text-sm font-bold uppercase tracking-wider text-blue-950 dark:text-yellow-400 mb-3">
        <Clock className="w-4 h-4 text-accent" />
        <span>{label}</span>
      </div>
      <div className="grid grid-cols-4 gap-2 sm:gap-4 max-w-md w-full">
        {timeBlocks.map((block) => (
          <div
            key={block.label}
            className="flex flex-col items-center justify-center p-3 sm:p-4 bg-white dark:bg-slate-900 rounded-lg shadow-md border border-yellow-300 dark:border-yellow-500/30"
          >
            <span className="text-2xl sm:text-4xl font-extrabold text-blue-950 dark:text-yellow-400 font-mono">
              {String(block.value).padStart(2, '0')}
            </span>
            <span className="text-[10px] sm:text-xs text-gray-500 dark:text-gray-400 uppercase font-semibold mt-1">
              {block.label}
            </span>
          </div>
        ))}
      </div>
      {secondsLeft <= 0 && endedText && (
        <div className="mt-4 inline-flex items-center gap-2 bg-amber-500/15 dark:bg-amber-400/15 text-amber-900 dark:text-amber-300 font-bold px-5 py-2 rounded-lg text-xs sm:text-sm border border-amber-400/50">
          <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <span>{endedText}</span>
        </div>
      )}
    </div>
  );
}
