import { useCallback, useEffect, useRef, useState } from "react";

/** Simple mm:ss countdown for the OTP resend timer. */
export function useCountdown(seconds: number) {
  const [remaining, setRemaining] = useState(seconds);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const clear = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };

  const start = useCallback((from: number = seconds) => {
    clear();
    setRemaining(from);
    timer.current = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          clear();
          return 0;
        }
        return r - 1;
      });
    }, 1000);
  }, [seconds]);

  useEffect(() => {
    start();
    return clear;
  }, [start]);

  const mm = String(Math.floor(remaining / 60)).padStart(2, "0");
  const ss = String(remaining % 60).padStart(2, "0");
  return { remaining, label: `${mm}:${ss}`, done: remaining === 0, restart: start };
}
