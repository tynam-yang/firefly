import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';
import { ageFromBirthMonth } from '@/lib/dating';

// 内容举报处理台：把漂流瓶 / 许愿墙 / 相亲区三处的举报汇总到一起。
// 每条举报都有独立状态，管理员可以：
//   - 下架内容（status → removed，该内容的待处理举报一并结案）
//   - 忽略举报（status → dismissed，内容恢复展示，判定不违规）
// 举报记录本身永不删除，处理结果与时间全部留痕。

const PAGE_SIZE = 20;
type Kind = 'drift' | 'wish' | 'dating';

type ReportRow = {
  id: string;
  reason: string;
  status: string;
  createdAt: Date;
  handledAt: Date | null;
  reporterId: number;
};

type Group = {
  kind: Kind;
  id: string;
  title: string | null;
  text: string;
  extra: string | null;
  status: string;
  createdAt: Date;
  hiddenAt: Date | null;
  removedAt: Date | null;
  removedReason: string | null;
  reportCount: number;
  authorId: number;
  reports: ReportRow[];
};

function parseKind(value: string | null): Kind | 'all' {
  return value === 'drift' || value === 'wish' || value === 'dating' ? value : 'all';
}

// 三个类型的内容主体字段差异较大，统一收成「标题 + 正文 + 补充信息」
const CONTENT_SELECT = {
  id: true,
  authorId: true,
  status: true,
  createdAt: true,
  hiddenAt: true,
  removedAt: true,
  removedReason: true,
  reportCount: true,
} as const;

async function loadDriftGroups(statusFilter: string): Promise<Group[]> {
  const ids = await prisma.driftBottleReport.findMany({
    where: statusFilter === 'all' ? {} : { status: statusFilter },
    select: { bottleId: true },
    distinct: ['bottleId'],
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  if (!ids.length) return [];
  const bottleIds = ids.map((r) => r.bottleId);
  const [rows, reports] = await Promise.all([
    prisma.driftBottle.findMany({ where: { id: { in: bottleIds } }, select: { ...CONTENT_SELECT, content: true } }),
    prisma.driftBottleReport.findMany({
      where: { bottleId: { in: bottleIds } },
      orderBy: { createdAt: 'desc' },
    }),
  ]);
  const reportMap = new Map<string, ReportRow[]>();
  for (const r of reports) {
    const list = reportMap.get(r.bottleId) ?? [];
    list.push(r);
    reportMap.set(r.bottleId, list);
  }
  return rows.map((r) => ({
    kind: 'drift' as const,
    id: r.id,
    title: null,
    text: r.content,
    extra: null,
    status: r.status,
    createdAt: r.createdAt,
    hiddenAt: r.hiddenAt,
    removedAt: r.removedAt,
    removedReason: r.removedReason,
    reportCount: r.reportCount,
    authorId: r.authorId,
    reports: reportMap.get(r.id) ?? [],
  }));
}

async function loadWishGroups(statusFilter: string): Promise<Group[]> {
  const ids = await prisma.wishReport.findMany({
    where: statusFilter === 'all' ? {} : { status: statusFilter },
    select: { wishId: true },
    distinct: ['wishId'],
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  if (!ids.length) return [];
  const wishIds = ids.map((r) => r.wishId);
  const [rows, reports] = await Promise.all([
    prisma.wish.findMany({
      where: { id: { in: wishIds } },
      select: { ...CONTENT_SELECT, content: true, category: true },
    }),
    prisma.wishReport.findMany({
      where: { wishId: { in: wishIds } },
      orderBy: { createdAt: 'desc' },
    }),
  ]);
  const reportMap = new Map<string, ReportRow[]>();
  for (const r of reports) {
    const list = reportMap.get(r.wishId) ?? [];
    list.push(r);
    reportMap.set(r.wishId, list);
  }
  return rows.map((r) => ({
    kind: 'wish' as const,
    id: r.id,
    title: null,
    text: r.content,
    extra: r.category,
    status: r.status,
    createdAt: r.createdAt,
    hiddenAt: r.hiddenAt,
    removedAt: r.removedAt,
    removedReason: r.removedReason,
    reportCount: r.reportCount,
    authorId: r.authorId,
    reports: reportMap.get(r.id) ?? [],
  }));
}

async function loadDatingGroups(statusFilter: string): Promise<Group[]> {
  const ids = await prisma.datingReport.findMany({
    where: statusFilter === 'all' ? {} : { status: statusFilter },
    select: { profileId: true },
    distinct: ['profileId'],
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  if (!ids.length) return [];
  const profileIds = ids.map((r) => r.profileId);
  const [rows, reports] = await Promise.all([
    prisma.datingProfile.findMany({
      where: { id: { in: profileIds } },
      select: {
        ...CONTENT_SELECT,
        name: true,
        gender: true,
        birthMonth: true,
        residence: true,
        hometown: true,
        intro: true,
      },
    }),
    prisma.datingReport.findMany({
      where: { profileId: { in: profileIds } },
      orderBy: { createdAt: 'desc' },
    }),
  ]);
  const reportMap = new Map<string, ReportRow[]>();
  for (const r of reports) {
    const list = reportMap.get(r.profileId) ?? [];
    list.push(r);
    reportMap.set(r.profileId, list);
  }
  return rows.map((r) => {
    const age = ageFromBirthMonth(r.birthMonth);
    const gender = r.gender === 'male' ? '男' : r.gender === 'female' ? '女' : '保密';
    return {
      kind: 'dating' as const,
      id: r.id,
      title: r.name,
      text: r.intro,
      extra: [gender, age ? `${age}岁` : '', r.residence || r.hometown].filter(Boolean).join(' · '),
      status: r.status,
      createdAt: r.createdAt,
      hiddenAt: r.hiddenAt,
      removedAt: r.removedAt,
      removedReason: r.removedReason,
      reportCount: r.reportCount,
      authorId: r.authorId,
      reports: reportMap.get(r.id) ?? [],
    };
  });
}

export async function GET(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const kind = parseKind(searchParams.get('type'));
  const rawStatus = searchParams.get('status') ?? 'pending';
  const status = ['pending', 'removed', 'dismissed', 'all'].includes(rawStatus)
    ? rawStatus
    : 'pending';
  const q = (searchParams.get('q') ?? '').trim().toLowerCase();
  const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10) || 1);

  const [driftPending, wishPending, datingPending] = await Promise.all([
    prisma.driftBottleReport.count({ where: { status: 'pending' } }),
    prisma.wishReport.count({ where: { status: 'pending' } }),
    prisma.datingReport.count({ where: { status: 'pending' } }),
  ]);

  const loaders: Promise<Group[]>[] = [];
  if (kind === 'all' || kind === 'drift') loaders.push(loadDriftGroups(status));
  if (kind === 'all' || kind === 'wish') loaders.push(loadWishGroups(status));
  if (kind === 'all' || kind === 'dating') loaders.push(loadDatingGroups(status));

  const groups = (await Promise.all(loaders)).flat();

  // 关键词只过滤内容本身，举报理由不参与搜索
  const filtered = q
    ? groups.filter((g) =>
        [g.title ?? '', g.text, g.extra ?? ''].some((s) => s.toLowerCase().includes(q)),
      )
    : groups;

  const authorIds = [...new Set(filtered.map((g) => g.authorId))];
  const reporterIds = [
    ...new Set(filtered.flatMap((g) => g.reports.map((r) => r.reporterId))),
  ];
  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set([...authorIds, ...reporterIds])] } },
    select: { id: true, name: true, phone: true, isGuest: true, banned: true },
  });
  const userMap = new Map(users.map((u) => [u.id, u]));

  // 每条内容按「待处理举报数 → 最近一条举报时间」排序
  const decorated = filtered.map((g) => {
    const pendingCount = g.reports.filter((r) => r.status === 'pending').length;
    const latestAt = g.reports.reduce<Date>(
      (latest, r) => (r.createdAt > latest ? r.createdAt : latest),
      g.createdAt,
    );
    return {
      kind: g.kind,
      id: g.id,
      title: g.title,
      text: g.text,
      extra: g.extra,
      status: g.status,
      createdAt: g.createdAt,
      hiddenAt: g.hiddenAt,
      removedAt: g.removedAt,
      removedReason: g.removedReason,
      reportCount: g.reportCount,
      pendingCount,
      handledCount: g.reports.length - pendingCount,
      latestAt,
      author: userMap.get(g.authorId) ?? null,
      reports: g.reports.map((r) => ({
        id: r.id,
        reason: r.reason,
        status: r.status,
        createdAt: r.createdAt,
        handledAt: r.handledAt,
        reporter: userMap.get(r.reporterId) ?? null,
      })),
    };
  });

  decorated.sort((a, b) => b.pendingCount - a.pendingCount || +b.latestAt - +a.latestAt);

  const total = decorated.length;
  const items = decorated.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return NextResponse.json({
    stats: {
      pending: driftPending + wishPending + datingPending,
      drift: driftPending,
      wish: wishPending,
      dating: datingPending,
    },
    total,
    page,
    pageSize: PAGE_SIZE,
    items,
  });
}

export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const kind = body?.type;
  const id = typeof body?.id === 'string' ? body.id : '';
  const action = body?.action;
  const reason =
    typeof body?.reason === 'string' && body.reason.trim()
      ? body.reason.trim().slice(0, 60)
      : '';

  if (
    (kind !== 'drift' && kind !== 'wish' && kind !== 'dating') ||
    !id ||
    (action !== 'remove' && action !== 'restore' && action !== 'dismiss')
  ) {
    return NextResponse.json({ error: '参数不合法' }, { status: 400 });
  }

  const now = new Date();

  if (kind === 'drift') {
    const bottle = await prisma.driftBottle.findUnique({
      where: { id },
      select: { id: true, fishedById: true, expiresAt: true },
    });
    if (!bottle) return NextResponse.json({ error: '瓶子不存在' }, { status: 404 });

    if (action === 'remove') {
      await prisma.$transaction([
        prisma.driftBottle.update({
          where: { id },
          data: {
            status: 'removed',
            removedAt: now,
            removedReason: reason || '举报核实后下架',
          },
        }),
        prisma.driftBottleReport.updateMany({
          where: { bottleId: id, status: 'pending' },
          data: { status: 'removed', handledAt: now },
        }),
      ]);
      return NextResponse.json({ ok: true });
    }

    if (action === 'dismiss') {
      await prisma.$transaction([
        prisma.driftBottleReport.updateMany({
          where: { bottleId: id, status: 'pending' },
          data: { status: 'dismissed', handledAt: now },
        }),
        // 判定不违规：清掉自动隐藏标记与累计数，让瓶子重新可见
        prisma.driftBottle.update({
          where: { id },
          data: { hiddenAt: null, reportCount: 0 },
        }),
      ]);
      return NextResponse.json({ ok: true });
    }

    // 恢复：过期的一并续 7 天，否则恢复后仍然看不见
    const expired = bottle.expiresAt.getTime() < Date.now();
    await prisma.driftBottle.update({
      where: { id },
      data: {
        status: bottle.fishedById ? 'fished' : 'pool',
        hiddenAt: null,
        removedAt: null,
        removedReason: null,
        reportCount: 0,
        ...(expired ? { expiresAt: new Date(Date.now() + 7 * 24 * 3600_000) } : {}),
      },
    });
    return NextResponse.json({ ok: true });
  }

  if (kind === 'wish') {
    const wish = await prisma.wish.findUnique({
      where: { id },
      select: { id: true, doneAt: true },
    });
    if (!wish) return NextResponse.json({ error: '愿望不存在' }, { status: 404 });

    if (action === 'remove') {
      await prisma.$transaction([
        prisma.wish.update({
          where: { id },
          data: {
            status: 'removed',
            removedAt: now,
            removedReason: reason || '举报核实后下架',
          },
        }),
        prisma.wishReport.updateMany({
          where: { wishId: id, status: 'pending' },
          data: { status: 'removed', handledAt: now },
        }),
      ]);
      return NextResponse.json({ ok: true });
    }

    if (action === 'dismiss') {
      await prisma.$transaction([
        prisma.wishReport.updateMany({
          where: { wishId: id, status: 'pending' },
          data: { status: 'dismissed', handledAt: now },
        }),
        prisma.wish.update({ where: { id }, data: { hiddenAt: null, reportCount: 0 } }),
      ]);
      return NextResponse.json({ ok: true });
    }

    await prisma.wish.update({
      where: { id },
      data: {
        status: wish.doneAt ? 'done' : 'open',
        hiddenAt: null,
        removedAt: null,
        removedReason: null,
        reportCount: 0,
      },
    });
    return NextResponse.json({ ok: true });
  }

  const profile = await prisma.datingProfile.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!profile) return NextResponse.json({ error: '资料不存在' }, { status: 404 });

  if (action === 'remove') {
    await prisma.$transaction([
      prisma.datingProfile.update({
        where: { id },
        data: {
          status: 'removed',
          hiddenAt: null,
          removedAt: now,
          removedReason: reason || '举报核实后下架',
        },
      }),
      prisma.datingReport.updateMany({
        where: { profileId: id, status: 'pending' },
        data: { status: 'removed', handledAt: now },
      }),
    ]);
    return NextResponse.json({ ok: true });
  }

  if (action === 'dismiss') {
    await prisma.$transaction([
      prisma.datingReport.updateMany({
        where: { profileId: id, status: 'pending' },
        data: { status: 'dismissed', handledAt: now },
      }),
      prisma.datingProfile.update({
        where: { id },
        data: { hiddenAt: null, reportCount: 0 },
      }),
    ]);
    return NextResponse.json({ ok: true });
  }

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
