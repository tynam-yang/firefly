import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';
import { ageFromBirthMonth } from '@/lib/dating';

// 相亲区后台：列表、筛选与统计。处置全部落库，注销账号后仍可追溯。
// 与漂流瓶/许愿墙后台一致：下架只打标记，不物理删除。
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

  // 关键词与「待处置」各自是一组 OR，必须用 AND 串起来：
  // 之前两个 OR 直接铺在同一层，后者会覆盖前者，导致带 pending 时搜索被静默忽略
  const conditions: Record<string, unknown>[] = [];
  if (q) {
    conditions.push({
      OR: [
        { name: { contains: q } },
        { intro: { contains: q } },
        { criteria: { contains: q } },
        { occupation: { contains: q } },
        { residence: { contains: q } },
        { hometown: { contains: q } },
      ],
    });
  }
  if (onlyPending) {
    conditions.push({ OR: [{ hiddenAt: { not: null } }, { reportCount: { gt: 0 } }] });
  }

  const where = {
    ...(status === 'open' || status === 'removed' ? { status } : {}),
    ...(onlyPending ? { removedAt: null } : {}),
    ...(onlyHandled ? { removedAt: { not: null } } : {}),
    ...(conditions.length ? { AND: conditions } : {}),
  };

  const [total, rows, open, todayCreated, pending, removed, comments, contactReqs] =
    await Promise.all([
      prisma.datingProfile.count({ where }),
      prisma.datingProfile.findMany({
        where,
        orderBy: [{ reportCount: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.datingProfile.count({
        where: { status: 'open', hiddenAt: null, removedAt: null },
      }),
      prisma.datingProfile.count({ where: { createdAt: { gte: today } } }),
      prisma.datingProfile.count({
        where: { removedAt: null, OR: [{ hiddenAt: { not: null } }, { reportCount: { gt: 0 } }] },
      }),
      prisma.datingProfile.count({ where: { removedAt: { not: null } } }),
      prisma.datingComment.count(),
      prisma.datingContactRequest.count(),
    ]);

  const ids = rows.map((r) => r.id);
  const authorIds = [...new Set(rows.map((r) => r.authorId))];
  const [authors, reports, commentRows, contactRows] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: authorIds } },
      select: { id: true, name: true, phone: true, isGuest: true, banned: true },
    }),
    prisma.datingReport.findMany({
      where: { profileId: { in: ids } },
      orderBy: { createdAt: 'desc' },
      select: { profileId: true, reporterId: true, reason: true, createdAt: true },
    }),
    prisma.datingComment.findMany({
      where: { profileId: { in: ids } },
      orderBy: { createdAt: 'asc' },
      select: { profileId: true, authorId: true, content: true, createdAt: true },
    }),
    prisma.datingContactRequest.findMany({
      where: { profileId: { in: ids } },
      select: { profileId: true, status: true },
    }),
  ]);

  const authorMap = new Map(authors.map((a) => [a.id, a]));
  const reportMap = new Map<string, { reporterId: number; reason: string; createdAt: Date }[]>();
  for (const r of reports) {
    const list = reportMap.get(r.profileId) ?? [];
    list.push({ reporterId: r.reporterId, reason: r.reason, createdAt: r.createdAt });
    reportMap.set(r.profileId, list);
  }
  const commentMap = new Map<string, { authorId: number; content: string; createdAt: Date }[]>();
  for (const c of commentRows) {
    const list = commentMap.get(c.profileId) ?? [];
    list.push({ authorId: c.authorId, content: c.content, createdAt: c.createdAt });
    commentMap.set(c.profileId, list);
  }
  const approvedMap = new Map<string, number>();
  for (const r of contactRows) {
    if (r.status === 'approved') {
      approvedMap.set(r.profileId, (approvedMap.get(r.profileId) ?? 0) + 1);
    }
  }

  return NextResponse.json({
    stats: { open, todayCreated, pending, removed, comments, contactRequests: contactReqs, total },
    page,
    pageSize,
    items: rows.map((r) => ({
      ...r,
      // 年龄由出生年月推算（表里不存冗余年龄）
      age: ageFromBirthMonth(r.birthMonth),
      // 后台是审核视角，照片列表直接给数组，省的页面再解析
      photoList: (() => {
        try {
          const arr = JSON.parse(r.photos);
          return Array.isArray(arr) ? (arr as string[]) : [];
        } catch {
          return [];
        }
      })(),
      author: authorMap.get(r.authorId) ?? null,
      reports: (reportMap.get(r.id) ?? []).slice(0, 5),
      reportTotal: (reportMap.get(r.id) ?? []).length,
      comments: (commentMap.get(r.id) ?? []).slice(0, 5),
      commentTotal: (commentMap.get(r.id) ?? []).length,
      approvedContacts: approvedMap.get(r.id) ?? 0,
    })),
  });
}

// 下架 / 恢复：下架不删数据，保留完整证据链
export async function PATCH(req: NextRequest) {
  const admin = await isAdmin();
  if (!admin) {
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

  const profile = await prisma.datingProfile.findUnique({
    where: { id },
    select: { id: true, status: true, removedAt: true },
  });
  if (!profile) {
    return NextResponse.json({ error: '资料不存在' }, { status: 404 });
  }

  if (action === 'remove') {
    const now = new Date();
    // 下架即结案：这份资料上还没处理的举报一并标记为「已下架内容」
    await prisma.$transaction([
      prisma.datingProfile.update({
        where: { id },
        data: {
          status: 'removed',
          hiddenAt: null,
          removedAt: now,
          removedReason: reason || '后台判定违规',
        },
      }),
      prisma.datingReport.updateMany({
        where: { profileId: id, status: 'pending' },
        data: { status: 'removed', handledAt: now },
      }),
    ]);
    return NextResponse.json({ ok: true });
  }

  // 恢复：清掉隐藏与下架标记，重新回到大厅
  await prisma.datingProfile.update({
    where: { id },
    data: {
      status: 'open',
      hiddenAt: null,
      removedAt: null,
      removedReason: null,
      reportCount: 0,
    },
  });
  return NextResponse.json({ ok: true });
}
