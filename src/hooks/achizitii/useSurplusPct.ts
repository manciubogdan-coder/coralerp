import { useCallback, useState } from 'react';
import { DEFAULT_SURPLUS_PCT, SURPLUS_CHOICES } from '@/lib/achizitii/orderCheck';

const KEY = 'achizitii-prag-surplus';
const read = () => {
  try { const v = Number(localStorage.getItem(KEY)); return SURPLUS_CHOICES.includes(v) ? v : DEFAULT_SURPLUS_PCT; } catch { return DEFAULT_SURPLUS_PCT; }
};

/** Surplus alert threshold (20/25/30 %), remembered on this device. */
export function useSurplusPct(): [number, (v: number) => void] {
  const [pct, setPct] = useState(read);
  const set = useCallback((v: number) => { setPct(v); try { localStorage.setItem(KEY, String(v)); } catch { /* storage unavailable */ } }, []);
  return [pct, set];
}
