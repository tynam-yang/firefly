import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { trackEvent } from '@/lib/analytics';
import { WISH, countTodayReports, wishRejected, wishUser } from '@/lib/wish';

// 举报：同一人对同一个愿望只能举报一次，满 3 人自动隐藏等后台处理
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await wishUser();
  if (wishRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;
  const { id } = await params;

  const wish = await prisma.wish.findUnique({
    where: { id },
    select: { id: true, authorId: true, removedAt: true },
  });
  if (!wish) {
    return NextResponse.json({ error: '这个愿望不存在' }, { status: 404 });
  }
  if (wish.authorId === user.id) {
    return NextResponse.json({ error: '不能举报自己的愿望' }, { status: 403 });
  }
  if (wish.removedAt) {
    return NextResponse.json({ error: '这个愿望已经下架' }, { status: 409 });
  }

  const todayReports = await countTodayReports(user.id);
  if (todayReports >= WISH.dailyReports) {
    return NextResponse.json({ error: '今天的举报次数用完了' }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  // 前端会把「类型 · 补充说明」拼成一句，留 120 字够长，别把后半句截掉
  const reason =
    typeof body?.reason === 'string' && body.reason.trim()
      ? body.reason.trim().slice(0, 120)
      : '内容不当';

  try {
    await prisma.wishReport.create({ data: { wishId: id, reporterId: user.id, reason } });
  } catch {
    return NextResponse.json({ error: '你已经举报过这个愿望了' }, { status: 409 });
  }

  const updated = await prisma.wish.update({
    where: { id },
    data: { reportCount: { increment: 1 } },
    select: { reportCount: true, hiddenAt: true },
  });

  // 达阈值自动隐藏；已隐藏的不重复写时间
  const reached = updated.reportCount >= WISH.autoHideReports;
  if (!updated.hiddenAt && reached) {
    await prisma.wish.update({ where: { id }, data: { hiddenAt: new Date() } });
  }

  void trackEvent({ name: 'wish_report', userId: user.id, guest: false });

  return NextResponse.json({ ok: true, hidden: Boolean(updated.hiddenAt) || reached });
}
