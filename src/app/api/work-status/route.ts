import { getFeatureFlags } from '@/lib/features';
import { getWorkHourLabels, getWorkSchedule, getWorkStatusText } from '@/lib/work-hours';
import { NextResponse } from 'next/server';

export async function GET() {
  const schedule = await getWorkSchedule();
  // 开放时间统一由 lib/work-hours 读配置（库里的优先，没配过才用 .env）
  const { workStart, workEnd, mode, modeLabel, alwaysOpen, text } = await getWorkHourLabels();
  // 功能总开关跟着工作状态一起下发：聊天页一次请求就能决定入口显不显示
  const features = await getFeatureFlags();
  return NextResponse.json({
    isWorking: schedule.isWorking,
    text: await getWorkStatusText(),
    // 「不关闭」和「没有任何开放时段」时没有下一次切换，前端按 null 处理
    nextChangeAt: schedule.nextChangeAt ? schedule.nextChangeAt.toISOString() : null,
    nextChangeLabel: schedule.nextChangeLabel,
    workStart,
    workEnd,
    alwaysOpen,
    scheduleMode: mode,
    scheduleLabel: modeLabel,
    scheduleText: text,
    features,
  });
}
