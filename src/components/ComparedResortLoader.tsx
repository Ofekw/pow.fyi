import { useEffect, useState } from 'react';
import { useResortData, type ResortData } from '@/hooks/useResortData';
import type { Resort } from '@/types';

interface Props {
  resort: Resort;
  /** Milliseconds to wait before loading, so several resorts don't start at once. */
  delay: number;
  /** Called on every change, and with undefined once the resort is removed. */
  onData: (slug: string, data: ResortData | undefined) => void;
}

/** Loads one added resort. Each has its own, so adding or removing one leaves the others alone. */
export function ComparedResortLoader({ resort, delay, onData }: Props) {
  const [firstDelay] = useState(delay);
  const [ready, setReady] = useState(firstDelay === 0);

  useEffect(() => {
    if (firstDelay === 0) return;
    const timer = setTimeout(() => setReady(true), firstDelay);
    return () => clearTimeout(timer);
  }, [firstDelay]);

  const data = useResortData(ready ? resort : undefined);
  const { slug } = resort;

  useEffect(() => {
    onData(slug, data);
    return () => onData(slug, undefined);
  }, [slug, data, onData]);

  return null;
}
