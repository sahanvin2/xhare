import { cn } from '@/lib/utils';

interface InlineChartProps {
  /** Series of numeric values rendered left-to-right. */
  data: number[];
  /** Optional x-axis labels (rendered at evenly spaced ticks). */
  labels?: string[];
  height?: number;
  color?: string;
  className?: string;
}

/**
 * Dependency-free SVG area chart used for Creator Studio analytics. Builds a
 * smooth path from the supplied data and fills the area underneath with a
 * translucent gradient. Falls back gracefully when the data set is empty.
 */
export function InlineChart({
  data,
  labels,
  height = 160,
  color = '#25F4EE',
  className,
}: InlineChartProps) {
  const width = 600;
  const pad = 8;
  const innerWidth = width - pad * 2;
  const innerHeight = height - pad * 2;

  if (data.length === 0) {
    return (
      <div className={cn('flex items-center justify-center bg-surface-1', className)} style={{ height }}>
        <span className="text-sm text-muted">No data yet</span>
      </div>
    );
  }

  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const range = max - min || 1;
  const safeValues = data.length === 1 ? [0, data[0]!] : data;
  const safeLabels =
    labels && labels.length === 1 ? ['Start', labels[0]!] : labels;
  const stepX = safeValues.length > 1 ? innerWidth / (safeValues.length - 1) : innerWidth;

  const points = safeValues.map((value, index) => {
    const x = pad + index * stepX;
    const y = pad + innerHeight - ((value - min) / range) * innerHeight;
    return { x, y };
  });

  const linePath = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(' ');

  const areaPath = points.length
    ? `${linePath} L ${points[points.length - 1]?.x.toFixed(1)} ${pad + innerHeight} L ${points[0]?.x.toFixed(1)} ${pad + innerHeight} Z`
    : '';

  const gradientId = 'inline-chart-fill';

  return (
    <div className={cn('rounded-xl border border-line bg-surface-1 p-3.5 overflow-hidden', className)}>
      <div className="w-full" style={{ height }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          className="h-full w-full"
          role="img"
          aria-label="Analytics chart"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.35" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={areaPath} fill={`url(#${gradientId})`} />
          <path d={linePath} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />
          {points.map((point, index) => (
            <circle key={index} cx={point.x} cy={point.y} r="4.5" fill={color}>
              <title>
                {safeLabels?.[index] ?? `Point ${index + 1}`}: {safeValues[index]}
              </title>
            </circle>
          ))}
        </svg>
      </div>
      {safeLabels && safeLabels.length > 0 && (
        <div className="mt-2.5 grid gap-2 text-[11px] text-muted" style={{ gridTemplateColumns: `repeat(${safeLabels.length}, minmax(0, 1fr))` }}>
          {safeLabels.map((label, index) => (
            <div key={index} className="min-w-0 text-center" title={`${label} (${safeValues[index] ?? 0})`}>
              <span className="block truncate font-medium text-fg/85">{label}</span>
              <span className="block text-[10px] font-mono text-muted">{safeValues[index] ?? 0}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}