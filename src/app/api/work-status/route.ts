import { getFeatureFlags } from '@/lib/features';
import { getWorkHourLabels, getWorkSchedule, getWorkStatusText } from '@/lib/work-hours';
import { NextResponse } from 'next/server';

export async function GET() {
  const schedule = getWorkSchedule();
  // 上下班时间统一由 lib/work-hours 从 env 解析，避免这里再存一份默认值
  const { workStart, workEnd } = getWorkHourLabels();
  // 功能总开关跟着工作状态一起下发：聊天页一次请求就能决定入口显不显示
  const features = await getFeatureFlags();
  return NextResponse.json({
    isWorking: schedule.isWorking,
    text: getWorkStatusText(),
    nextChangeAt: schedule.nextChangeAt.toISOString(),
    nextChangeLabel: schedule.nextChangeLabel,
    workStart,
    workEnd,
    features,
  });
}
