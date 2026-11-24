import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { trackEvent } from '@/lib/analytics';
import { DATING, countTodayReports, datingRejected, datingUser } from '@/lib/dating';

// 举报：大厅里的资料对所有人可见，所以任何注册用户都能举报；
// 自己举报自己没意义，直接挡掉。同一人对同一份资料只能举报一次。
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await datingUser();
  if (datingRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;
  const { id } = await params;

  const profile = await prisma.datingProfile.findUnique({
    where: { id },
    select: { id: true, authorId: true, removedAt: true, reportCount: true },
  });
  if (!profile) {
    return NextResponse.json({ error: '这份资料不存在' }, { status: 404 });
  }
  if (profile.authorId === user.id) {
    return NextResponse.json({ error: '不能举报自己的资料' }, { status: 403 });
  }
  if (profile.removedAt) {
    return NextResponse.json({ error: '这份资料已被下架' }, { status: 403 });
  }

  if ((await countTodayReports(user.id)) >= DATING.dailyReports) {
    return NextResponse.json(
      { error: `一天最多举报 ${DATING.dailyReports} 次，有情况可以直接找管理员` },
      { status: 429 },
    );
  }

  const body = await req.json().catch(() => null);
  // 前端会把「类型 · 补充说明」拼成一句，留 150 字够长（相亲的说明可写到 80）
  const reason =
    typeof body?.reason === 'string' && body.reason.trim()
      ? body.reason.trim().slice(0, 150)
      : '内容不当';

  try {
    await prisma.datingReport.create({
      data: { profileId: id, reporterId: user.id, reason },
    });
  } catch {
    // 命中 [profileId, reporterId] 唯一索引：同一个人已经举报过
    return NextResponse.json({ error: '你已经举报过这份资料了' }, { status: 409 });
  }

  const updated = await prisma.datingProfile.update({
    where: { id },
    data: { reportCount: { increment: 1 } },
    select: { reportCount: true },
  });

  // 举报达到阈值先隐藏，等内容下架或举报被后台否掉再恢复
  const shouldHide = updated.reportCount >= DATING.autoHideReports;
  if (shouldHide) {
    await prisma.datingProfile.update({
      where: { id },
      data: { hiddenAt: new Date() },
    });
  }

  void trackEvent({ name: 'dating_report', userId: user.id, guest: false });

  return NextResponse.json({ ok: true, hidden: shouldHide });
}
