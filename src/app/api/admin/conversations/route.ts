import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';

const PAGE_SIZE = 20;
const SEVERITY_WEIGHT: Record<string, number> = { normal: 1, danger: 2, extreme: 3 };

// 群会话列表：只展示会话概要，风险言论作为预警附带返回
export async function GET(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') ?? '').trim();
  const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10) || 1);

  const where = {
    type: 'group',
    deletedAt: null,
    ...(q ? { name: { contains: q } } : {}),
  };

  const [total, conversations] = await Promise.all([
    prisma.conversation.count({ where }),
    prisma.conversation.findMany({
      where,
      select: {
        id: true,
        name: true,
        banned: true,
        updatedAt: true,
        announcement: true,
        announcementAt: true,
        announcementBy: true,
        _count: { select: { members: true, messages: true } },
        messages: {
          take: 1,
          orderBy: { createdAt: 'desc' },
          select: {
            content: true,
            createdAt: true,
            sender: { select: { name: true } },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);

  const alerts = await prisma.moderationAlert.findMany({
    where: {
      handledAt: null,
      conversationId: { in: conversations.map((c) => c.id) },
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      conversationId: true,
      content: true,
      severity: true,
      senderName: true,
      imageUrl: true,
      createdAt: true,
    },
  });

  const alertMap = new Map<string, typeof alerts>();
  for (const alert of alerts) {
    const list = alertMap.get(alert.conversationId) ?? [];
    list.push(alert);
    alertMap.set(alert.conversationId, list);
  }

  return NextResponse.json({
    total,
    page,
    conversations: conversations.map((c) => {
      const convAlerts = alertMap.get(c.id) ?? [];
      const maxSeverity = convAlerts.reduce<string | null>((acc, a) => {
        if (!acc) return a.severity;
        return SEVERITY_WEIGHT[a.severity] > SEVERITY_WEIGHT[acc] ? a.severity : acc;
      }, null);
      return {
        id: c.id,
        name: c.name,
        banned: c.banned,
        updatedAt: c.updatedAt,
        announcement: c.announcement
          ? { content: c.announcement, createdAt: c.announcementAt, by: c.announcementBy }
          : null,
        memberCount: c._count.members,
        messageCount: c._count.messages,
        lastMessage: c.messages[0]
          ? {
              content: c.messages[0].content,
              createdAt: c.messages[0].createdAt,
              senderName: c.messages[0].sender?.name ?? '未知',
            }
          : null,
        alertCount: convAlerts.length,
        maxSeverity,
        alerts: convAlerts.slice(0, 3),
      };
    }),
  });
}

// 封禁 / 解封群聊，或发布群公告（萤火虫大群公告只能在这里发布）
export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const id = typeof body.id === 'string' ? body.id : '';
  if (!id) {
    return NextResponse.json({ error: '缺少群 ID' }, { status: 400 });
  }

  const conv = await prisma.conversation.findUnique({ where: { id } });
  if (!conv || conv.type !== 'group') {
    return NextResponse.json({ error: '群聊不存在' }, { status: 404 });
  }

  // 发布 / 更新公告（每个群只保留一条）
  if (typeof body.announcement === 'string') {
    const content = body.announcement.trim();
    if (!content) {
      return NextResponse.json({ error: '公告内容不能为空' }, { status: 400 });
    }
    if (content.length > 500) {
      return NextResponse.json({ error: '公告最多 500 个字' }, { status: 400 });
    }
    const updated = await prisma.conversation.update({
      where: { id },
      data: {
        announcement: content,
        announcementAt: new Date(),
        announcementBy: '管理员',
      },
      select: { announcement: true, announcementAt: true, announcementBy: true },
    });
    return NextResponse.json({ ok: true, ...updated });
  }

  const banned = !!body.banned;
  const updated = await prisma.conversation.update({
    where: { id },
    data: { banned, bannedAt: banned ? new Date() : null },
  });

  return NextResponse.json({ ok: true, banned: updated.banned });
}
