import { getWorkHourLabels, getWorkSchedule, getWorkStatusText } from '@/lib/work-hours';
import { NextResponse } from 'next/server';

export function GET() {
  const schedule = getWorkSchedule();
  // 上下班时间统一由 lib/work-hours 从 env 解析，避免这里再存一份默认值
  const { workStart, workEnd } = getWorkHourLabels();
  return NextResponse.json({
    isWorking: schedule.isWorking,
    text: getWorkStatusText(),
    nextChangeAt: schedule.nextChangeAt.toISOString(),
    nextChangeLabel: schedule.nextChangeLabel,
    workStart,
    workEnd,
  });
}
