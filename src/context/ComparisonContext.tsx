import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

interface AxisRange {
  axis: string;
  min: number;
  max: number;
}

interface Comparison {
  /** Panels are too narrow for the usual chart labels. */
  compact: boolean;
  ranges: AxisRange[];
  register: (range: AxisRange) => () => void;
}

const ComparisonContext = createContext<Comparison | null>(null);

/** Gives charts of the same kind one scale, covering only the charts currently shown. */
export function ComparisonProvider({
  compact = false,
  children,
}: {
  compact?: boolean;
  children: ReactNode;
}) {
  const [ranges, setRanges] = useState<AxisRange[]>([]);
  const register = useCallback((range: AxisRange) => {
    setRanges((current) => [...current, range]);
    return () => setRanges((current) => current.filter((item) => item !== range));
  }, []);
  const value = useMemo(() => ({ compact, ranges, register }), [compact, ranges, register]);
  return <ComparisonContext.Provider value={value}>{children}</ComparisonContext.Provider>;
}

/** Null when a chart stands alone. */
export function useComparison(): Comparison | null {
  return useContext(ComparisonContext);
}

/** The range that fits every chart sharing this axis, or null when the chart stands alone. */
export function useSharedRange(
  axis: string,
  min: number,
  max: number,
): { min: number; max: number } | null {
  const comparison = useComparison();
  const register = comparison?.register;
  // A chart without any readings has min > max, and shouldn't affect the others.
  useLayoutEffect(
    () => (min <= max ? register?.({ axis, min, max }) : undefined),
    [register, axis, min, max],
  );

  let low = min;
  let high = max;
  for (const range of comparison?.ranges ?? []) {
    if (range.axis !== axis) continue;
    low = Math.min(low, range.min);
    high = Math.max(high, range.max);
  }
  const shared = comparison !== null && low <= high;
  return useMemo(() => (shared ? { min: low, max: high } : null), [shared, low, high]);
}
