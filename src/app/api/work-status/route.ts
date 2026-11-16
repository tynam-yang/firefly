import { getWorkSchedule, getWorkStatusText } from '@/lib/work-hours';
import { NextResponse } from 'next/server';

const DEFAULT_CONFIG = {
  workStart: 8.5,
  workEnd: 17.5,
};

function parseHour(value: string | undefined, fallback: number): number {
  const n = parseFloat(value ?? '');
  return Number.isFinite(n) ? n : fallback;
}

function formatHour(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function GET() {
  const schedule = getWorkSchedule();
  const workStart = formatHour(
    parseHour(process.env.WORK_START_HOUR, DEFAULT_CONFIG.workStart),
  );
  const workEnd = formatHour(
    parseHour(process.env.WORK_END_HOUR, DEFAULT_CONFIG.workEnd),
  );
  return NextResponse.json({
    isWorking: schedule.isWorking,
    text: getWorkStatusText(),
    nextChangeAt: schedule.nextChangeAt.toISOString(),
    nextChangeLabel: schedule.nextChangeLabel,
    workStart,
    workEnd,
  });
}
