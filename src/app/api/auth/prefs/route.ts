// 个人界面偏好：目前只有随机密聊 / 漂流瓶 / 许愿墙三个入口开关。
// 偏好跟着账号走，游客没有入口菜单，所以这里直接拒绝游客。

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import {
  parseUiPrefs,
  serializeUiPrefs,
  UI_PREF_KEYS,
  type UiPrefs,
} from '@/lib/ui-prefs';

async function readPrefs(userId: number): Promise<UiPrefs> {
  const record = await prisma.user.findUnique({
    where: { id: userId },
    select: { uiPrefs: true },
  });
  return parseUiPrefs(record?.uiPrefs);
}

export async function GET() {
  const user = await getCurrentUser();
  if (user.isGuest) {
    return NextResponse.json({ error: '游客不支持保存偏好，请先注册或登录' }, { status: 403 });
  }
  return NextResponse.json({ prefs: await readPrefs(user.id) });
}

// 局部更新：只处理请求里出现的键，没传的保持原样，避免前端漏字段把开关重置
export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (user.isGuest) {
    return NextResponse.json({ error: '游客不支持保存偏好，请先注册或登录' }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as Partial<Record<string, unknown>>;
  const next = await readPrefs(user.id);
  let touched = false;

  for (const key of UI_PREF_KEYS) {
    const value = body[key];
    if (value === undefined) continue;
    if (typeof value !== 'boolean') {
      return NextResponse.json({ error: '设置项格式不正确' }, { status: 400 });
    }
    next[key] = value;
    touched = true;
  }

  if (!touched) {
    return NextResponse.json({ error: '没有需要更新的设置' }, { status: 400 });
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { uiPrefs: serializeUiPrefs(next) },
  });

  return NextResponse.json({ ok: true, prefs: next });
}
