import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';
import { resolveCities } from '@/lib/geo';

const PAGE_SIZE = 20;

// 登录日志列表（支持按用户、手机号、IP、浏览器搜索）
export async function GET(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') ?? '').trim();
  const rawUserId = (searchParams.get('userId') ?? '').trim();
  const userId = rawUserId ? Number(rawUserId) : null;
  const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10) || 1);

  const where = userId && Number.isInteger(userId)
    ? { userId }
    : q
      ? {
          OR: [
            { phone: { contains: q } },
            { ip: { contains: q } },
            { browser: { contains: q } },
            { os: { contains: q } },
            { device: { contains: q } },
            { user: { name: { contains: q } } },
            { user: { realName: { contains: q } } },
          ],
        }
      : {};

  const [total, logs] = await Promise.all([
    prisma.loginLog.count({ where }),
    prisma.loginLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        user: { select: { id: true, name: true, isGuest: true } },
      },
    }),
  ]);

  const cities = await resolveCities(
    logs.map((log) => log.ip).filter((ip): ip is string => !!ip),
  );

  // 首次解析到的城市回写数据库，后续访问直接读取
  await Promise.all(
    logs
      .filter((log) => !log.city && log.ip && cities[log.ip])
      .map((log) =>
        prisma.loginLog
          .update({ where: { id: log.id }, data: { city: cities[log.ip!] } })
          .catch(() => {}),
      ),
  );

  return NextResponse.json({
    total,
    page,
    logs: logs.map((log) => ({
      ...log,
      city: log.city ?? (log.ip ? cities[log.ip] || null : null),
    })),
  });
}
