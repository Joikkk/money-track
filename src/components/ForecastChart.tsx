'use client';

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ForecastChartPoint } from '@/lib/forecast';
import { formatCompactRupiah, formatRupiah } from '@/lib/format';

interface ForecastChartProps {
  points: ForecastChartPoint[];
  limit: number;
  accentColor?: string;
}

export function ForecastChart({
  points,
  limit,
  accentColor = '#0F172A',
}: ForecastChartProps) {
  const maxVal = Math.max(
    limit,
    ...points.map((p) => Math.max(p.actual ?? 0, p.forecast ?? 0)),
    10000
  );

  return (
    <div className="h-60 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 10, right: 12, left: 4, bottom: 4 }}>
          <CartesianGrid stroke="#E2E8F0" vertical={false} />
          <XAxis
            dataKey="day"
            tickLine={false}
            axisLine={{ stroke: '#E2E8F0' }}
            tick={{ fontSize: 11, fill: '#64748B' }}
            interval="preserveStartEnd"
          />
          <YAxis
            domain={[0, Math.ceil(maxVal * 1.1)]}
            tickFormatter={(v: number) => formatCompactRupiah(v)}
            tickLine={false}
            axisLine={false}
            width={58}
            tick={{ fontSize: 11, fill: '#64748B' }}
          />
          <Tooltip
            formatter={(value: unknown, name: string) => [
              typeof value === 'number' ? formatRupiah(value) : '-',
              name === 'actual' ? 'Aktual kumulatif' : 'Proyeksi akhir bulan',
            ]}
            labelFormatter={(day) => `Tanggal ${day}`}
            contentStyle={{
              backgroundColor: '#FFFFFF',
              borderColor: '#E2E8F0',
              borderRadius: '12px',
              fontSize: '12px',
              boxShadow: '0 4px 16px rgba(15,23,42,0.08)',
            }}
          />
          {limit > 0 && (
            <ReferenceLine
              y={limit}
              stroke="#DC2626"
              strokeDasharray="4 4"
              strokeWidth={1.5}
              label={{
                value: `Batas ${formatCompactRupiah(limit)}`,
                position: 'insideTopRight',
                fill: '#DC2626',
                fontSize: 11,
                fontWeight: 600,
              }}
            />
          )}
          <Line
            type="monotone"
            dataKey="actual"
            stroke={accentColor}
            strokeWidth={2.25}
            dot={false}
            activeDot={{ r: 4 }}
            connectNulls={false}
            isAnimationActive={false}
          />
          <Line
            type="linear"
            dataKey="forecast"
            stroke="#64748B"
            strokeWidth={2}
            strokeDasharray="5 5"
            dot={false}
            activeDot={{ r: 4 }}
            connectNulls={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
