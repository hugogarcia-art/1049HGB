'use client';

import { EmptyState } from './ui';

type ChartSeries = { name: string; color: string; points: number[] };

function maxValue(series: ChartSeries[]) {
  return Math.max(1, ...series.flatMap((item) => item.points.map((value) => Number(value) || 0)));
}

export function LineChart({ labels, series, height = 190 }: { labels: string[]; series: ChartSeries[]; height?: number }) {
  if (!labels.length || !series.length) {
    return <EmptyState title="Sin datos en el período" description="Las gráficas se dibujan con registros reales de la base de datos." />;
  }
  const width = 680;
  const padX = 34;
  const padY = 16;
  const innerW = width - padX - 12;
  const innerH = height - padY - 28;
  const max = maxValue(series);
  const x = (index: number) => padX + (labels.length === 1 ? innerW / 2 : (index / (labels.length - 1)) * innerW);
  const y = (value: number) => padY + innerH - ((Number(value) || 0) / max) * innerH;

  return (
    <div>
      <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`} style={{ height }} preserveAspectRatio="none" role="img" aria-label="Gráfico de evolución">
        <defs>
          {series.map((item, index) => (
            <linearGradient key={item.name} id={`area-${index}-${item.name.replace(/\W/g, '')}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={item.color} stopOpacity="0.32" />
              <stop offset="100%" stopColor={item.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
          <g key={ratio}>
            <line
              x1={padX}
              x2={width - 12}
              y1={padY + innerH * ratio}
              y2={padY + innerH * ratio}
              stroke="rgba(148,163,184,.14)"
              strokeDasharray="4 5"
            />
            <text x={2} y={padY + innerH * ratio + 3} fontSize="9" fill="var(--muted)">
              {Math.round(max * (1 - ratio))}
            </text>
          </g>
        ))}
        {series.map((item, seriesIndex) => {
          const points = item.points.map((value, index) => `${x(index)},${y(value)}`).join(' ');
          const area = `${padX},${padY + innerH} ${points} ${x(item.points.length - 1)},${padY + innerH}`;
          return (
            <g key={item.name}>
              <polygon points={area} fill={`url(#area-${seriesIndex}-${item.name.replace(/\W/g, '')})`} />
              <polyline points={points} fill="none" stroke={item.color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
              {item.points.map((value, index) => (
                <circle key={index} cx={x(index)} cy={y(value)} r="2.4" fill={item.color} />
              ))}
            </g>
          );
        })}
        {labels.map((label, index) =>
          index % Math.max(1, Math.ceil(labels.length / 6)) === 0 ? (
            <text key={index} x={x(index)} y={height - 6} fontSize="9" fill="var(--muted)" textAnchor="middle">
              {label}
            </text>
          ) : null,
        )}
      </svg>
      <div className="chart-legend">
        {series.map((item) => (
          <span key={item.name}>
            <i className="legend-dot" style={{ background: item.color }} /> {item.name}
          </span>
        ))}
      </div>
    </div>
  );
}

export function BarChart({ items, height = 190 }: { items: Array<{ label: string; value: number; color?: string }>; height?: number }) {
  if (!items.length) {
    return <EmptyState title="Sin datos para comparar" description="Crea campañas o registra ventas para ver la comparación." />;
  }
  const width = 680;
  const padX = 30;
  const innerW = width - padX - 12;
  const innerH = height - 46;
  const max = Math.max(1, ...items.map((item) => Number(item.value) || 0));
  const slot = innerW / items.length;
  const barW = Math.min(46, slot * 0.55);

  return (
    <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`} style={{ height }} preserveAspectRatio="none" role="img" aria-label="Gráfico de barras">
      {[0, 0.5, 1].map((ratio) => (
        <line
          key={ratio}
          x1={padX}
          x2={width - 12}
          y1={16 + innerH * ratio}
          y2={16 + innerH * ratio}
          stroke="rgba(148,163,184,.14)"
          strokeDasharray="4 5"
        />
      ))}
      {items.map((item, index) => {
        const h = ((Number(item.value) || 0) / max) * innerH;
        return (
          <g key={`${item.label}-${index}`}>
            <rect
              x={padX + slot * index + (slot - barW) / 2}
              y={16 + innerH - h}
              width={barW}
              height={Math.max(2, h)}
              rx="6"
              fill={item.color ?? '#3b82f6'}
              opacity="0.88"
            />
            <text x={padX + slot * index + slot / 2} y={height - 18} fontSize="9" fill="var(--muted)" textAnchor="middle">
              {item.label.length > 16 ? `${item.label.slice(0, 15)}…` : item.label}
            </text>
            <text x={padX + slot * index + slot / 2} y={12 + innerH - h} fontSize="9" fill="var(--text)" textAnchor="middle">
              {item.value}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function DonutChart({ items, centerLabel = 'Total' }: { items: Array<{ label: string; value: number; color: string }>; centerLabel?: string }) {
  const total = items.reduce((sum, item) => sum + (Number(item.value) || 0), 0);
  if (!total) {
    return <EmptyState title="Sin distribución" description="Los segmentos aparecerán cuando haya contactos registrados." />;
  }
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
      <svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="Gráfico de distribución">
        <circle cx="70" cy="70" r={radius} fill="none" stroke="rgba(148,163,184,.16)" strokeWidth="16" />
        {items.map((item) => {
          const share = (Number(item.value) || 0) / total;
          const dash = share * circumference;
          const circle = (
            <circle
              key={item.label}
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke={item.color}
              strokeWidth="16"
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 70 70)"
              strokeLinecap="butt"
            />
          );
          offset += dash;
          return circle;
        })}
        <text x="70" y="67" textAnchor="middle" fontSize="22" fontWeight="700" fill="var(--text)">
          {total}
        </text>
        <text x="70" y="83" textAnchor="middle" fontSize="9" fill="var(--muted)">
          {centerLabel}
        </text>
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 11 }}>
        {items.map((item) => (
          <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <i className="legend-dot" style={{ background: item.color }} />
            <span style={{ minWidth: 130 }}>{item.label}</span>
            <strong>{item.value}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
