import { getSessionUser } from '@/lib/auth';
import { trackEvent, type AnalyticsEventName } from '@/lib/analytics';
import { NextRequest, NextResponse } from 'next/server';

// 前端可上报的事件白名单：只允许「行为信号」，防止被当成任意写入口
const CLIENT_EVENTS = new Set<AnalyticsEventName>([
  'visit',
  'register_view',
  'gate_speedchat',
  'gate_register',
]);

// 行为埋点：前端 fire-and-forget 调用，失败也不影响页面
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const event = typeof body?.event === 'string' ? (body.event as AnalyticsEventName) : null;
  if (!event || !CLIENT_EVENTS.has(event)) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  // 用只读会话：不因为一次埋点就凭空创建游客
  const user = await getSessionUser();
  if (user) {
    await trackEvent({
      name: event,
      userId: user.id,
      guest: user.isGuest,
      source: typeof body?.source === 'string' ? body.source : null,
    });
  }
  return NextResponse.json({ ok: true });
}
