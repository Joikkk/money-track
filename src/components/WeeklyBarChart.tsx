'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCompactRupiah, formatRupiah } from '@/lib/format';
import { useTheme } from './ThemeProvider';

export interface WeeklyBarPoint {
  weekIndex: number;
  label: string;
  shortLabel: string;
  total: number;
}

interface WeeklyBarChartProps {
  data: WeeklyBarPoint[];
  selectedWeek: number | null;
  onSelectWeek: (weekIndex: number | null) => void;
}

export function WeeklyBarChart({
  data,
  selectedWeek,
  onSelectWeek,
}: WeeklyBarChartProps) {
  const { resolvedMode } = useTheme();
  const isDark = resolvedMode === 'dark';

  const gridColor = isDark ? '#243248' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#64748B';
  const barActive = isDark ? '#34D399' : '#0F172A';
  const barMuted = isDark ? '#2B3B55' : '#CBD5E1';
  const tooltipBg = isDark ? '#131C2E' : '#FFFFFF';
  const tooltipBorder = isDark ? '#364763' : '#E2E8F0';
  const tooltipText = isDark ? '#F1F5F9' : '#0F172A';

  return (
    <div className="h-52 w-full sm:h-56">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 6, left: 0, bottom: 2 }}>
          <CartesianGrid stroke={gridColor} vertical={false} />
          <XAxis
            dataKey="shortLabel"
            tickLine={false}
            axisLine={{ stroke: gridColor }}
            tick={{ fontSize: 12, fill: tickColor }}
          />
          <YAxis
            domain={[0, 'auto']}
            tickFormatter={(v: number) => formatCompactRupiah(v)}
            tickLine={false}
            axisLine={false}
            width={52}
            tick={{ fontSize: 11, fill: tickColor }}
          />
          <Tooltip
            cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)' }}
            formatter={(value: unknown) => [
              typeof value === 'number' ? formatRupiah(value) : '-',
              'Pengeluaran',
            ]}
            labelFormatter={(_, payload) =>
              payload?.[0]?.payload?.label ?? 'Minggu'
            }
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
          <Bar
            dataKey="total"
            maxBarSize={28}
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
            onClick={(entry) => {
              const idx = entry?.weekIndex as number | undefined;
              if (!idx) return;
              onSelectWeek(selectedWeek === idx ? null : idx);
            }}
            style={{ cursor: 'pointer' }}
          >
            {data.map((item) => (
              <Cell
                key={item.weekIndex}
                fill={
                  selectedWeek === null || selectedWeek === item.weekIndex
                    ? barActive
                    : barMuted
                }
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
