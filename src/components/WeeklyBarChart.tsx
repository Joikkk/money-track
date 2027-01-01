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

export interface WeeklyBarPoint {
  weekIndex: number; // 1..5
  label: string; // "M1 (1-7)"
  shortLabel: string; // "M1"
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
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 8, left: 4, bottom: 4 }}>
          <CartesianGrid stroke="#E2E8F0" vertical={false} />
          <XAxis
            dataKey="shortLabel"
            tickLine={false}
            axisLine={{ stroke: '#E2E8F0' }}
            tick={{ fontSize: 12, fill: '#475569' }}
          />
          <YAxis
            domain={[0, 'auto']}
            tickFormatter={(v: number) => formatCompactRupiah(v)}
            tickLine={false}
            axisLine={false}
            width={58}
            tick={{ fontSize: 11, fill: '#64748B' }}
          />
          <Tooltip
            formatter={(value: unknown) => [
              typeof value === 'number' ? formatRupiah(value) : '-',
              'Pengeluaran',
            ]}
            labelFormatter={(_, payload) =>
              payload?.[0]?.payload?.label ?? 'Minggu'
            }
            contentStyle={{
              backgroundColor: '#FFFFFF',
              borderColor: '#E2E8F0',
              borderRadius: '12px',
              fontSize: '12px',
              boxShadow: '0 4px 16px rgba(15,23,42,0.08)',
            }}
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
                    ? '#0F172A'
                    : '#CBD5E1'
                }
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
