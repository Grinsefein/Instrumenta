import type { ChartType } from '../lib/types';

interface ChartDatum {
  label: string;
  value: number;
}

interface ChartViewProps {
  title: string;
  type: ChartType;
  data: ChartDatum[];
  color?: string;
}

const PIE_PALETTE = ['#0F9D58', '#1A73E8', '#E37400', '#7C3AED', '#0D9488', '#D93025', '#475569'];

export function ChartView({ title, type, data, color = '#0F9D58' }: ChartViewProps) {
  const width = 460;
  const height = 240;
  const pad = { top: 20, right: 20, bottom: 42, left: 54 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  if (data.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-4 text-center text-xs text-slate-500">
        {title} — Select a valid label and numeric value range.
      </div>
    );
  }

  const maxVal = Math.max(1, ...data.map((d) => Math.max(0, d.value)));
  const formatCompact = (n: number) =>
    Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k` : String(Math.round(n));

  if (type === 'pie') {
    const total = data.reduce((sum, d) => sum + Math.max(0, d.value), 0) || 1;
    let angle = -Math.PI / 2;
    const cx = 120;
    const cy = 110;
    const r = 82;

    return (
      <div className="bg-white border border-slate-200 rounded-lg p-4">
        <h3 className="font-display text-sm font-semibold text-slate-900 mb-2">{title}</h3>
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <svg viewBox="0 0 240 220" className="w-44 h-44 shrink-0" role="img" aria-label={title}>
            {data.map((d, i) => {
              const frac = Math.max(0, d.value) / total;
              const startAngle = angle;
              angle += frac * Math.PI * 2;
              const endAngle = angle;
              const largeArc = frac > 0.5 ? 1 : 0;
              const x1 = cx + r * Math.cos(startAngle);
              const y1 = cy + r * Math.sin(startAngle);
              const x2 = cx + r * Math.cos(endAngle);
              const y2 = cy + r * Math.sin(endAngle);
              const path =
                frac >= 0.999
                  ? `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 -${r * 2} 0`
                  : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
              return (
                <path
                  key={`${d.label}-${i}`}
                  d={path}
                  fill={PIE_PALETTE[i % PIE_PALETTE.length]}
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                >
                  <title>{`${d.label}: ${d.value.toLocaleString()} (${(frac * 100).toFixed(1)}%)`}</title>
                </path>
              );
            })}
          </svg>
          <ul className="space-y-1.5 text-xs flex-1 min-w-0">
            {data.map((d, i) => (
              <li key={`${d.label}-${i}`} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    style={{ backgroundColor: PIE_PALETTE[i % PIE_PALETTE.length] }}
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                  />
                  <span className="truncate text-slate-700">{d.label}</span>
                </span>
                <span className="font-mono tabular-nums text-slate-600 shrink-0">
                  {((Math.max(0, d.value) / total) * 100).toFixed(0)}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  const stepX = plotW / Math.max(1, data.length);
  const points = data.map((d, i) => {
    const x = pad.left + (type === 'bar' ? i * stepX + stepX / 2 : (i / Math.max(1, data.length - 1)) * plotW);
    const y = pad.top + plotH - (Math.max(0, d.value) / maxVal) * plotH;
    return { x, y, ...d };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x} ${pad.top + plotH} L ${points[0].x} ${pad.top + plotH} Z`
      : '';

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4">
      <h3 className="font-display text-sm font-semibold text-slate-900 mb-2">{title}</h3>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" role="img" aria-label={title}>
        {/* Horizontal gridlines */}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = pad.top + plotH - t * plotH;
          return (
            <g key={t}>
              <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke="#E2E8F0" strokeWidth="1" />
              <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#64748B" fontFamily="JetBrains Mono, monospace">
                {formatCompact(maxVal * t)}
              </text>
            </g>
          );
        })}

        {type === 'bar' &&
          points.map((p, i) => {
            const bw = Math.max(12, Math.min(44, stepX * 0.62));
            const h = pad.top + plotH - p.y;
            return (
              <rect
                key={i}
                x={p.x - bw / 2}
                y={p.y}
                width={bw}
                height={Math.max(1, h)}
                rx="3"
                fill={color}
              >
                <title>{`${p.label}: ${p.value.toLocaleString()}`}</title>
              </rect>
            );
          })}

        {type === 'area' && <path d={areaPath} fill={color} fillOpacity="0.16" />}
        {(type === 'line' || type === 'area') && (
          <path d={linePath} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />
        )}
        {(type === 'line' || type === 'area' || type === 'scatter') &&
          points.map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={type === 'scatter' ? 5 : 3.5} fill={color} stroke="#FFFFFF" strokeWidth="1.5">
              <title>{`${p.label}: ${p.value.toLocaleString()}`}</title>
            </circle>
          ))}

        {/* X labels */}
        {points.map((p, i) => (
          <text
            key={i}
            x={p.x}
            y={height - 14}
            textAnchor="middle"
            fontSize="10"
            fill="#475569"
          >
            {p.label.length > 10 ? `${p.label.slice(0, 9)}…` : p.label}
          </text>
        ))}
      </svg>
    </div>
  );
}
