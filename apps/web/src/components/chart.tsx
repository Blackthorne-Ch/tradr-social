'use client';

import { useEffect, useId, useRef, useState } from 'react';

export type ChartCandle = { seq: number; open: string; high: string; low: string; close: string };
export type ChartProps = {
  candles: ChartCandle[];
  reference?: string;
  entry?: string | null;
  exit?: string | null;
  label?: string;
};

/** Only pass the server-authorized prefix. No timestamps or hidden series live here. */
export default function Chart({ candles, reference, entry, exit, label = 'Graphique des prix révélés' }: ChartProps) {
  const chartId = useId();
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  useEffect(() => {
    const node = container.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(200, entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  // SVG coordinates follow the rendered width, preserving readable 12px labels on mobile.
  const height = width < 600 ? 260 : 330;
  const left = 14;
  const right = 82;
  const top = 24;
  const bottom = 36;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const values = candles.flatMap((candle) => [Number(candle.low), Number(candle.high)]);
  for (const value of [reference, entry, exit]) if (value) values.push(Number(value));
  const rawMin = values.length ? Math.min(...values) : 0;
  const rawMax = values.length ? Math.max(...values) : 1;
  const range = Math.max(rawMax - rawMin, rawMax * 0.005, 0.01);
  const low = rawMin - range * 0.14;
  const high = rawMax + range * 0.14;
  const scaleY = (value: number) => top + (high - value) / (high - low) * plotHeight;
  const slots = Math.max(50, candles.length);
  const candleWidth = Math.min(10, plotWidth / slots * 0.65);
  const scaleX = (index: number) => left + (index + 0.5) / slots * plotWidth;
  const last = candles.at(-1);
  const lastPrice = Number(last?.close ?? reference ?? '0');
  const formatPrice = (value: number) => value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div ref={container} className="chart" style={{ width: '100%', overflow: 'hidden' }}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={chartId} style={{ display: 'block', width: '100%', minHeight: 180 }}>
        <title id={chartId}>{label}. {candles.length} bougies visibles. Dernier cours : {formatPrice(lastPrice)}.</title>
        <defs>
          <pattern id={`${chartId}-diagonal`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="#36363C" strokeWidth="1" opacity="0.07" />
          </pattern>
        </defs>
        {Array.from({ length: 5 }, (_, i) => {
          const price = high - (high - low) * i / 4;
          const y = scaleY(price);
          return <g key={i}>
            <line x1={left} y1={y} x2={width - right} y2={y} stroke="#DCDCE0" strokeWidth="1" />
            <text x={width - right + 12} y={y + 4} fontFamily="var(--font-mono), monospace" fontSize="12" fill="#606068">{formatPrice(price)}</text>
          </g>;
        })}
        {candles.length < 50 && <>
          <rect x={left + candles.length / slots * plotWidth} y={top} width={(slots - candles.length) / slots * plotWidth} height={plotHeight} fill={`url(#${chartId}-diagonal)`} />
          {candles.length <= 35 && width > 500 && <text x={left + (candles.length + (slots - candles.length) / 2) / slots * plotWidth} y={top + plotHeight / 2} textAnchor="middle" fontSize="12" fill="#686870" fontFamily="var(--font-mono), monospace">À RÉVÉLER</text>}
        </>}
        {reference && <line x1={left} x2={width - right} y1={scaleY(Number(reference))} y2={scaleY(Number(reference))} stroke="#929298" strokeWidth="1" strokeDasharray="5 5" />}
        {candles.map((candle, index) => {
          const x = scaleX(index);
          const open = Number(candle.open);
          const close = Number(candle.close);
          const rising = close >= open;
          const color = rising ? '#006466' : '#36363C';
          return <g key={candle.seq}>
            <line x1={x} x2={x} y1={scaleY(Number(candle.high))} y2={scaleY(Number(candle.low))} stroke={color} strokeWidth="1.3" />
            <rect x={x - candleWidth / 2} y={Math.min(scaleY(open), scaleY(close))} width={candleWidth} height={Math.max(1.7, Math.abs(scaleY(open) - scaleY(close)))} fill={rising ? '#E1EFEA' : color} stroke={color} strokeWidth="1" />
          </g>;
        })}
        {!!last && <g>
          <line x1={scaleX(candles.length - 1)} x2={width - right} y1={scaleY(lastPrice)} y2={scaleY(lastPrice)} stroke="#006466" strokeWidth="1" strokeDasharray="3 4" />
          <rect x={width - right + 4} y={scaleY(lastPrice) - 13} width={right - 5} height="26" fill="#006466" />
          <text x={width - right + 10} y={scaleY(lastPrice) + 4} fill="white" fontSize="11" fontFamily="var(--font-mono), monospace">{formatPrice(lastPrice)}</text>
        </g>}
        {[{ value: entry, title: 'ENTRÉE', color: '#006466' }, { value: exit, title: 'SORTIE', color: '#36363C' }].map(({ value, title, color }) => value ? <g key={title}>
          <line x1={left} x2={width - right} y1={scaleY(Number(value))} y2={scaleY(Number(value))} stroke={color} strokeWidth="1.2" strokeDasharray="8 4" />
          <text x={left + 6} y={scaleY(Number(value)) - 6} fill={color} fontSize="11" fontWeight="600" fontFamily="var(--font-mono), monospace">{title} {formatPrice(Number(value))}</text>
        </g> : null)}
        <text x={left} y={height - 8} fill="#686870" fontSize="12" fontFamily="var(--font-mono), monospace">{width < 400 ? 'CONTEXTE' : 'CONTEXTE VISIBLE'}</text>
        <text x={width - 10} y={height - 8} textAnchor="end" fill="#686870" fontSize="11" fontFamily="var(--font-mono), monospace">{Math.max(0, candles.length - 30).toString().padStart(2, '0')} / 20</text>
      </svg>
    </div>
  );
}
