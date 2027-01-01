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
import { useTheme } from './ThemeProvider';

interface ForecastChartProps {
  points: ForecastChartPoint[];
  limit: number;
  accentColor?: string;
}

export function ForecastChart({
  points,
  limit,
  accentColor,
}: ForecastChartProps) {
  const { resolvedMode } = useTheme();
  const isDark = resolvedMode === 'dark';

  const gridColor = isDark ? '#243248' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#64748B';
  const lineColor = accentColor ?? (isDark ? '#34D399' : '#0F172A');
  const forecastColor = isDark ? '#94A3B8' : '#64748B';
  const limitColor = isDark ? '#F87171' : '#DC2626';
  const tooltipBg = isDark ? '#131C2E' : '#FFFFFF';
  const tooltipBorder = isDark ? '#364763' : '#E2E8F0';
  const tooltipText = isDark ? '#F1F5F9' : '#0F172A';

  const maxVal = Math.max(
    limit,
    ...points.map((p) => Math.max(p.actual ?? 0, p.forecast ?? 0)),
    10000
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ink-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-0.5 w-4 rounded-full"
            style={{ backgroundColor: lineColor }}
            aria-hidden="true"
          />
          <span>Aktual</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-4 border-t-2 border-dashed"
            style={{ borderColor: forecastColor }}
            aria-hidden="true"
          />
          <span>Estimasi Akhir Bulan</span>
        </span>
        {limit > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-4 border-t-2 border-dashed"
              style={{ borderColor: limitColor }}
              aria-hidden="true"
            />
            <span className="tabular-nums">Batas {formatCompactRupiah(limit)}</span>
          </span>
        )}
      </div>

      <div className="h-56 w-full sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 2 }}>
            <CartesianGrid stroke={gridColor} vertical={false} />
            <XAxis
              dataKey="day"
              tickLine={false}
              axisLine={{ stroke: gridColor }}
              tick={{ fontSize: 11, fill: tickColor }}
              interval="preserveStartEnd"
              minTickGap={16}
            />
            <YAxis
              domain={[0, Math.ceil(maxVal * 1.12)]}
              tickFormatter={(v: number) => formatCompactRupiah(v)}
              tickLine={false}
              axisLine={false}
              width={52}
              tick={{ fontSize: 11, fill: tickColor }}
            />
            <Tooltip
              formatter={(value: unknown, name: string) => [
                typeof value === 'number' ? formatRupiah(value) : '-',
                name === 'actual' ? 'Aktual' : 'Estimasi Akhir Bulan',
              ]}
              labelFormatter={(day) => `Tanggal ${day}`}
              contentStyle={{
                backgroundColor: tooltipBg,
                borderColor: tooltipBorder,
                color: tooltipText,
                borderRadius: '12px',
                fontSize: '12px',
                boxShadow: isDark ? 'none' : '0 4px 16px rgba(15,23,42,0.08)',
              }}
              itemStyle={{ color: tooltipText }}
              labelStyle={{ color: tickColor, marginBottom: '2px' }}
            />
            {limit > 0 && (
              <ReferenceLine
                y={limit}
                stroke={limitColor}
                strokeDasharray="4 4"
                strokeWidth={1.5}
              />
            )}
            <Line
              type="monotone"
              dataKey="actual"
              stroke={lineColor}
              strokeWidth={2.25}
              dot={false}
              activeDot={{ r: 5 }}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              type="linear"
              dataKey="forecast"
              stroke={forecastColor}
              strokeWidth={2}
              strokeDasharray="5 5"
              dot={false}
              activeDot={{ r: 5 }}
              connectNulls={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
