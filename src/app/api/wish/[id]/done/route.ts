import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { trackEvent } from '@/lib/analytics';
import { wishRejected, wishUser } from '@/lib/wish';

// 作者把愿望收下来：标记「已实现」；愿望仍留在墙上，其他人还能继续回应
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await wishUser();
  if (wishRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;
  const { id } = await params;

  const wish = await prisma.wish.findUnique({
    where: { id },
    select: { id: true, authorId: true, status: true, removedAt: true, hiddenAt: true },
  });

  if (!wish) {
    return NextResponse.json({ error: '这个愿望不存在' }, { status: 404 });
  }
  // 「已实现」是许愿人自己的事：别人连改都改不了，只能看
  if (wish.authorId !== user.id) {
    return NextResponse.json({ error: '只有许愿的人可以把它标成已实现' }, { status: 403 });
  }
  if (wish.removedAt) {
    return NextResponse.json({ error: '这个愿望已被撤回或下架' }, { status: 403 });
  }
  if (wish.hiddenAt) {
    return NextResponse.json({ error: '这个愿望因举报过多被隐藏了，先等管理员处理' }, { status: 403 });
  }
  if (wish.status !== 'open') {
    return NextResponse.json({ error: '这个愿望已经标过已实现了' }, { status: 409 });
  }

  // 落库时再卡一次「本人 + 还挂着」：连点两次时后一次会失败，不会重复写时间
  const changed = await prisma.wish.updateMany({
    where: { id, authorId: user.id, status: 'open', removedAt: null, hiddenAt: null },
    data: { status: 'done', doneAt: new Date(), unseenReplies: 0 },
  });
  if (changed.count === 0) {
    return NextResponse.json({ error: '这个愿望的状态刚变了，刷新看看' }, { status: 409 });
  }

  void trackEvent({ name: 'wish_done', userId: user.id, guest: false });

  return NextResponse.json({ ok: true });
}
