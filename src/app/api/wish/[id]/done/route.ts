import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { trackEvent } from '@/lib/analytics';
import { wishRejected, wishUser } from '@/lib/wish';

// 作者把愿望收下来：标记「已实现」，墙上不再接受新的回应
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await wishUser();
  if (wishRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;
  const { id } = await params;

  const wish = await prisma.wish.findUnique({
    where: { id },
    select: { id: true, authorId: true, status: true, removedAt: true },
  });

  if (!wish) {
    return NextResponse.json({ error: '这个愿望不存在' }, { status: 404 });
  }
  if (wish.authorId !== user.id) {
    return NextResponse.json({ error: '只有许愿的人可以收下它' }, { status: 403 });
  }
  if (wish.removedAt) {
    return NextResponse.json({ error: '这个愿望已被撤回或下架' }, { status: 403 });
  }
  if (wish.status !== 'open') {
    return NextResponse.json({ error: '这个愿望已经收下啦' }, { status: 409 });
  }

  await prisma.wish.update({
    where: { id },
    data: { status: 'done', doneAt: new Date(), unseenReplies: 0 },
  });

  void trackEvent({ name: 'wish_done', userId: user.id, guest: false });

  return NextResponse.json({ ok: true });
}
