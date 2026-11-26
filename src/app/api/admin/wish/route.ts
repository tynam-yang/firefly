import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';

// 许愿墙后台：列表、筛选与统计。处置全部落库，注销账号后仍可追溯。
export async function GET(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status') ?? 'all';
  const q = (searchParams.get('q') ?? '').trim();
  const onlyPending = searchParams.get('pending') === '1';
  const onlyHandled = searchParams.get('handled') === '1';
  const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10) || 1);
  const pageSize = 20;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const where = {
    ...(status === 'open' || status === 'done' || status === 'removed' ? { status } : {}),
    ...(q ? { content: { contains: q } } : {}),
    // 审核三态：待处理 = 未下架但被举报/隐藏；已处理 = 已下架结案
    ...(onlyPending
      ? {
          removedAt: null,
          OR: [{ hiddenAt: { not: null } }, { reportCount: { gt: 0 } }],
        }
      : {}),
    ...(onlyHandled ? { removedAt: { not: null } } : {}),
  };

  const [total, rows, wall, todayWishes, todayHelps, pending, done, removed] = await Promise.all([
    prisma.wish.count({ where }),
    prisma.wish.findMany({
      where,
      orderBy: [{ reportCount: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.wish.count({
      where: { status: 'open', hiddenAt: null, removedAt: null, expiresAt: { gt: new Date() } },
    }),
    prisma.wish.count({ where: { createdAt: { gte: today } } }),
    prisma.wishReply.count({ where: { createdAt: { gte: today } } }),
    prisma.wish.count({
      where: { removedAt: null, OR: [{ hiddenAt: { not: null } }, { reportCount: { gt: 0 } }] },
    }),
    prisma.wish.count({ where: { status: 'done' } }),
    prisma.wish.count({ where: { status: 'removed' } }),
  ]);

  const authorIds = [...new Set(rows.map((r) => r.authorId))];
  const [authors, reports, replies] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: authorIds } },
      select: { id: true, name: true, phone: true, isGuest: true, banned: true },
    }),
    prisma.wishReport.findMany({
      where: { wishId: { in: rows.map((r) => r.id) } },
      orderBy: { createdAt: 'desc' },
      select: { wishId: true, reporterId: true, reason: true, createdAt: true },
    }),
    prisma.wishReply.findMany({
      where: { wishId: { in: rows.map((r) => r.id) } },
      orderBy: { createdAt: 'asc' },
      select: { wishId: true, content: true, createdAt: true },
    }),
  ]);

  const authorMap = new Map(authors.map((a) => [a.id, a]));
  const reportMap = new Map<string, { reporterId: number; reason: string; createdAt: Date }[]>();
  for (const r of reports) {
    const list = reportMap.get(r.wishId) ?? [];
    list.push({ reporterId: r.reporterId, reason: r.reason, createdAt: r.createdAt });
    reportMap.set(r.wishId, list);
  }
  const replyMap = new Map<string, { content: string; createdAt: Date }[]>();
  for (const r of replies) {
    const list = replyMap.get(r.wishId) ?? [];
    list.push({ content: r.content, createdAt: r.createdAt });
    replyMap.set(r.wishId, list);
  }

  return NextResponse.json({
    stats: { wall, todayWishes, todayHelps, pending, done, removed, total },
    page,
    pageSize,
    items: rows.map((r) => ({
      ...r,
      author: authorMap.get(r.authorId) ?? null,
      reports: (reportMap.get(r.id) ?? []).slice(0, 5),
      replies: (replyMap.get(r.id) ?? []).slice(0, 5),
    })),
  });
}

// 下架 / 恢复：下架不删数据，保留完整证据链
export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const id = typeof body?.id === 'string' ? body.id : '';
  const action = typeof body?.action === 'string' ? body.action : '';
  const reason =
    typeof body?.reason === 'string' && body.reason.trim()
      ? body.reason.trim().slice(0, 60)
      : '';

  if (!id || (action !== 'remove' && action !== 'restore')) {
    return NextResponse.json({ error: '参数不合法' }, { status: 400 });
  }

  const wish = await prisma.wish.findUnique({
    where: { id },
    select: { id: true, status: true, doneAt: true, expiresAt: true },
  });
  if (!wish) {
    return NextResponse.json({ error: '愿望不存在' }, { status: 404 });
  }

  if (action === 'remove') {
    const now = new Date();
    // 下架即结案：这个愿望上还没处理的举报一并标记为「已下架内容」
    await prisma.$transaction([
      prisma.wish.update({
        where: { id },
        data: {
          status: 'removed',
          removedAt: now,
          removedReason: reason || '后台判定违规',
          unseenReplies: 0,
        },
      }),
      prisma.wishReport.updateMany({
        where: { wishId: id, status: 'pending' },
        data: { status: 'removed', handledAt: now },
      }),
    ]);
    return NextResponse.json({ ok: true });
  }

  // 恢复：清掉隐藏与下架标记，回到「挂着」或「已实现」；
  // 已经过期的续 14 天，否则恢复后仍然看不见
  const expired = wish.expiresAt.getTime() < Date.now();
  await prisma.wish.update({
    where: { id },
    data: {
      status: wish.status === 'done' || wish.doneAt ? 'done' : 'open',
      hiddenAt: null,
      removedAt: null,
      removedReason: null,
      reportCount: 0,
      ...(expired ? { expiresAt: new Date(Date.now() + 14 * 24 * 3600_000) } : {}),
    },
  });
  return NextResponse.json({ ok: true });
}
