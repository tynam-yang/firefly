import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';

// 漂流瓶后台：列表、筛选与统计。审核数据全部落库，注销账号后仍可追溯。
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
    ...(status === 'pool' || status === 'fished' || status === 'removed'
      ? { status }
      : {}),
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

  const [total, rows, poolCount, todayThrows, todayFishes, todayReplies, pending, removed] =
    await Promise.all([
      prisma.driftBottle.count({ where }),
      prisma.driftBottle.findMany({
        where,
        orderBy: [{ reportCount: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          authorId: true,
          content: true,
          status: true,
          riskLevel: true,
          createdAt: true,
          expiresAt: true,
          fishedById: true,
          fishedAt: true,
          reply: true,
          repliedAt: true,
          reportCount: true,
          hiddenAt: true,
          removedAt: true,
          removedReason: true,
        },
      }),
      prisma.driftBottle.count({
        where: { status: 'pool', hiddenAt: null, expiresAt: { gt: new Date() } },
      }),
      prisma.driftBottle.count({ where: { createdAt: { gte: today } } }),
      prisma.driftBottle.count({ where: { fishedAt: { gte: today } } }),
      prisma.driftBottle.count({ where: { repliedAt: { gte: today } } }),
      prisma.driftBottle.count({
        where: {
          removedAt: null,
          OR: [{ hiddenAt: { not: null } }, { reportCount: { gt: 0 } }],
        },
      }),
      prisma.driftBottle.count({ where: { status: 'removed' } }),
    ]);

  const authorIds = [...new Set(rows.map((r) => r.authorId))];
  const authors = await prisma.user.findMany({
    where: { id: { in: authorIds } },
    select: { id: true, name: true, phone: true, isGuest: true, banned: true },
  });
  const authorMap = new Map(authors.map((a) => [a.id, a]));

  // 一次性取回这批瓶子的举报理由，避免每行查一次
  const reports = await prisma.driftBottleReport.findMany({
    where: { bottleId: { in: rows.map((r) => r.id) } },
    orderBy: { createdAt: 'desc' },
    select: { bottleId: true, reporterId: true, reason: true, createdAt: true },
  });
  const reportMap = new Map<string, { reporterId: number; reason: string; createdAt: Date }[]>();
  for (const r of reports) {
    const list = reportMap.get(r.bottleId) ?? [];
    list.push({ reporterId: r.reporterId, reason: r.reason, createdAt: r.createdAt });
    reportMap.set(r.bottleId, list);
  }

  return NextResponse.json({
    stats: {
      pool: poolCount,
      todayThrows,
      todayFishes,
      todayReplies,
      pending,
      removed,
      total,
    },
    page,
    pageSize,
    items: rows.map((r) => ({
      ...r,
      author: authorMap.get(r.authorId) ?? null,
      reports: (reportMap.get(r.id) ?? []).slice(0, 5),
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

  const bottle = await prisma.driftBottle.findUnique({
    where: { id },
    select: { id: true, fishedById: true, status: true, expiresAt: true },
  });
  if (!bottle) {
    return NextResponse.json({ error: '瓶子不存在' }, { status: 404 });
  }

  if (action === 'remove') {
    const now = new Date();
    // 下架即结案：这只瓶子上还没处理的举报一并标记为「已下架内容」
    await prisma.$transaction([
      prisma.driftBottle.update({
        where: { id },
        data: {
          status: 'removed',
          removedAt: now,
          removedReason: reason || '后台判定违规',
        },
      }),
      prisma.driftBottleReport.updateMany({
        where: { bottleId: id, status: 'pending' },
        data: { status: 'removed', handledAt: now },
      }),
    ]);
    return NextResponse.json({ ok: true });
  }

  // 恢复：清掉隐藏与下架标记，回到「漂着」或「已被捞走」；
  // 已经过期的续 7 天，否则恢复后仍然看不见
  const expired = bottle.expiresAt.getTime() < Date.now();
  await prisma.driftBottle.update({
    where: { id },
    data: {
      status: bottle.fishedById ? 'fished' : 'pool',
      hiddenAt: null,
      removedAt: null,
      removedReason: null,
      // 已结案的举报不再计入待处理
      reportCount: 0,
      ...(expired
        ? { expiresAt: new Date(Date.now() + 7 * 24 * 3600_000) }
        : {}),
    },
  });
  return NextResponse.json({ ok: true });
}
