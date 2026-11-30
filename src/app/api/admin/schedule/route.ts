import { NextRequest, NextResponse } from 'next/server';
import { isAdmin } from '@/lib/admin';
import { describeSchedule, type ScheduleConfig } from '@/lib/schedule-shared';
import {
  getScheduleConfig,
  getScheduleSource,
  getWorkSchedule,
  getWorkStatusText,
  previewSchedule,
  saveScheduleConfig,
} from '@/lib/work-hours';

// 后台「系统设置 → 开放时间」：读写规则，并顺手把当前状态与未来 7 天排期算好，
// 页面不用自己再实现一遍跨夜、节假日这些判断。

async function snapshot(config: ScheduleConfig) {
  const schedule = await getWorkSchedule();
  return {
    config,
    summary: describeSchedule(config),
    // env：还没有保存过，当前沿用 .env 的初始时段
    source: await getScheduleSource(),
    status: {
      isWorking: schedule.isWorking,
      nextChangeAt: schedule.nextChangeAt ? schedule.nextChangeAt.toISOString() : null,
      nextChangeLabel: schedule.nextChangeLabel,
      text: await getWorkStatusText(),
    },
    preview: previewSchedule(config, 7),
  };
}

export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未授权' }, { status: 401 });
  }
  return NextResponse.json(await snapshot(await getScheduleConfig()));
}

export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未授权' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: '请求参数格式错误' }, { status: 400 });
  }

  const raw = (body as { config?: unknown }).config ?? body;
  const config = await saveScheduleConfig(raw);
  return NextResponse.json(await snapshot(config));
}
