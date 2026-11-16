import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';

// 风险言论预警列表（未处理）
export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const [alerts, normal, danger, extreme, political] = await Promise.all([
    prisma.moderationAlert.findMany({
      where: { handledAt: null },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    prisma.moderationAlert.count({ where: { handledAt: null, severity: 'normal' } }),
    prisma.moderationAlert.count({ where: { handledAt: null, severity: 'danger' } }),
    prisma.moderationAlert.count({ where: { handledAt: null, severity: 'extreme' } }),
    prisma.moderationAlert.count({ where: { handledAt: null, severity: 'political' } }),
  ]);

  const convs = await prisma.conversation.findMany({
    where: { id: { in: alerts.map((a) => a.conversationId) } },
    select: { id: true, banned: true },
  });
  const bannedMap = new Map(convs.map((c) => [c.id, c.banned]));

  return NextResponse.json({
    alerts: alerts.map((a) => ({ ...a, banned: bannedMap.get(a.conversationId) ?? false })),
    total: normal + danger + extreme + political,
    counts: { normal, danger, extreme, political },
  });
}

// 标记预警为已处理
export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const id = typeof body.id === 'string' ? body.id : '';
  if (!id) return NextResponse.json({ error: '缺少预警 ID' }, { status: 400 });

  await prisma.moderationAlert.update({
    where: { id },
    data: { handledAt: new Date() },
  });

  return NextResponse.json({ ok: true });
}
