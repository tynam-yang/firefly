import { NextRequest, NextResponse } from 'next/server';
import { isAdmin } from '@/lib/admin';
import {
  BOT_SETTING_KEYS,
  getBotSettings,
  invalidateBotSettingsCache,
  updateBotSettings,
  type BotSettings,
} from '@/lib/bot-settings';

// 读取机器人设置
export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }
  return NextResponse.json(await getBotSettings());
}

// 修改机器人设置：只接受已知的布尔开关
export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const patch: Partial<BotSettings> = {};

  for (const key of BOT_SETTING_KEYS) {
    const value = body[key];
    if (value === undefined) continue;
    if (typeof value !== 'boolean') {
      return NextResponse.json({ error: `参数 ${key} 必须是布尔值` }, { status: 400 });
    }
    patch[key] = value;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: '没有需要修改的设置' }, { status: 400 });
  }

  const settings = await updateBotSettings(patch);
  invalidateBotSettingsCache();
  return NextResponse.json(settings);
}
