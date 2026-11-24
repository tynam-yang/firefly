import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCustomBlockedWords } from '@/lib/blocked-words';
import { trackEvent } from '@/lib/analytics';
import { rejectPublicContent } from '@/lib/public-guard';
import { WISH, countTodayHelps, inspectWishText, wishRejected, wishTextRejected, wishUser } from '@/lib/wish';

const CHANNEL = { id: 'wishing-wall', name: '许愿墙' } as const;

// 回应一个愿望：任何注册用户都能帮，可以多个人一起回应，也可以多次回应
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await wishUser();
  if (wishRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;
  const { id } = await params;

  const wish = await prisma.wish.findUnique({
    where: { id },
    select: {
      id: true,
      authorId: true,
      status: true,
      hiddenAt: true,
      removedAt: true,
      expiresAt: true,
    },
  });

  if (!wish) {
    return NextResponse.json({ error: '这个愿望不存在' }, { status: 404 });
  }
  if (wish.authorId === user.id) {
    return NextResponse.json({ error: '不用回应自己的愿望，等别人来吧' }, { status: 403 });
  }
  if (wish.removedAt) {
    return NextResponse.json({ error: '这个愿望已被撤回或下架' }, { status: 403 });
  }
  if (wish.hiddenAt) {
    return NextResponse.json({ error: '这个愿望因举报过多已被隐藏' }, { status: 403 });
  }
  // 已实现（done）的愿望继续接受回应：它是别人帮着实现的，后来人想补一句也很正常
  if (wish.status !== 'open' && wish.status !== 'done') {
    return NextResponse.json({ error: '这个愿望已经不在墙上了' }, { status: 409 });
  }
  if (wish.expiresAt.getTime() <= Date.now()) {
    return NextResponse.json({ error: '这个愿望已经沉底了' }, { status: 409 });
  }

  const todayHelps = await countTodayHelps(user.id);
  if (todayHelps >= WISH.dailyHelps) {
    return NextResponse.json(
      { error: `一天最多回应 ${WISH.dailyHelps} 个愿望，明天再来吧` },
      { status: 429 },
    );
  }

  const body = await req.json().catch(() => null);
  const raw = typeof body?.content === 'string' ? body.content : '';

  const customWords = await getCustomBlockedWords();
  const inspected = inspectWishText(raw, customWords, WISH.replyMaxLength);
  if (wishTextRejected(inspected)) {
    return rejectPublicContent(req, user, raw, inspected, CHANNEL, '回应');
  }

  try {
    // 计数与回应放在同一个事务里：先按状态条件抢占，失败就整体回滚，
    // 不会出现「愿望已被下架，却多出一条回应」的脏数据。
    const ok = await prisma.$transaction(async (tx) => {
      const updated = await tx.wish.updateMany({
        where: { id, status: { in: ['open', 'done'] }, removedAt: null, hiddenAt: null },
        data: {
          replyCount: { increment: 1 },
          unseenReplies: { increment: 1 },
        },
      });
      if (updated.count === 0) return false;
      await tx.wishReply.create({
        data: {
          wishId: id,
          authorId: user.id,
          content: inspected.content,
          riskLevel: inspected.riskLevel,
        },
      });
      return true;
    });
    if (!ok) {
      return NextResponse.json({ error: '这个愿望刚被下架了，回应没发出去' }, { status: 409 });
    }
  } catch {
    return NextResponse.json({ error: '回应没发出去，稍后再试一次' }, { status: 500 });
  }

  void trackEvent({ name: 'wish_reply', userId: user.id, guest: false });

  return NextResponse.json({ ok: true, reply: inspected.content });
}
