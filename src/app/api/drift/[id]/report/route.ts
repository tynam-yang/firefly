import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { trackEvent } from '@/lib/analytics';
import { DRIFT, countTodayReports, driftUser, driftRejected } from '@/lib/drift';

// 举报：只有捞到这一瓶的人见过内容，所以只有他能举报
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await driftUser();
  if (driftRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;
  const { id } = await params;

  const bottle = await prisma.driftBottle.findUnique({
    where: { id },
    select: { id: true, fishedById: true, removedAt: true, reportCount: true },
  });
  if (!bottle) {
    return NextResponse.json({ error: '瓶子不存在' }, { status: 404 });
  }
  if (bottle.fishedById !== user.id) {
    return NextResponse.json({ error: '只能举报自己捞到的瓶子' }, { status: 403 });
  }
  if (bottle.removedAt) {
    return NextResponse.json({ error: '这只瓶子已被下架' }, { status: 403 });
  }

  if ((await countTodayReports(user.id)) >= DRIFT.dailyReports) {
    return NextResponse.json(
      { error: `一天最多举报 ${DRIFT.dailyReports} 次，有情况可以直接找管理员` },
      { status: 429 },
    );
  }

  const body = await req.json().catch(() => null);
  // 前端会把「类型 · 补充说明」拼成一句，留 120 字够长，别把后半句截掉
  const reason =
    typeof body?.reason === 'string' && body.reason.trim()
      ? body.reason.trim().slice(0, 120)
      : '内容不当';

  try {
    await prisma.driftBottleReport.create({
      data: { bottleId: id, reporterId: user.id, reason },
    });
  } catch {
    // 命中 [bottleId, reporterId] 唯一索引：同一个人已经举报过
    return NextResponse.json({ error: '你已经举报过这只瓶子了' }, { status: 409 });
  }

  const updated = await prisma.driftBottle.update({
    where: { id },
    data: { reportCount: { increment: 1 } },
    select: { reportCount: true },
  });

  // 举报达到阈值先隐藏，等内容下架或举报被后台否掉再恢复
  const shouldHide = updated.reportCount >= DRIFT.autoHideReports;
  if (shouldHide) {
    await prisma.driftBottle.update({
      where: { id },
      data: { hiddenAt: new Date() },
    });
  }

  void trackEvent({ name: 'bottle_report', userId: user.id, guest: false });

  return NextResponse.json({ ok: true, hidden: shouldHide });
}
