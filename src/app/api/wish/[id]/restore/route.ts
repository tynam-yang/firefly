import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isSelfRemoved, wishRejected, wishUser } from '@/lib/wish';

// 把下架的愿望重新挂回大厅。只允许作者本人、只允许「自己下架」的那种。
// 时间戳沿用原来的：它算旧愿望，不会因为上架就跳到墙的最前面。
// 上下架与「有没有实现」无关：已实现的愿望上架后仍是 done，只是重新出现在墙上。
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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
      doneAt: true,
      removedAt: true,
      removedReason: true,
      hiddenAt: true,
      expiresAt: true,
    },
  });

  if (!wish) {
    return NextResponse.json({ error: '这个愿望不存在' }, { status: 404 });
  }
  if (wish.authorId !== user.id) {
    return NextResponse.json({ error: '只能上架自己许的愿望' }, { status: 403 });
  }
  if (!wish.removedAt) {
    return NextResponse.json({ error: '这个愿望本来就在墙上' }, { status: 409 });
  }
  if (!isSelfRemoved(wish.removedReason)) {
    return NextResponse.json(
      { error: '这个愿望不是你自己下架的，不能上架' },
      { status: 403 },
    );
  }

  // 被举报隐藏、已经过期，仍然允许上架（作者得能把东西挂回去），
  // 但大厅那边的过滤条件会继续挡住它们，所以回来一个 note 让提示说实话。
  const note = wish.hiddenAt ? 'hidden' : wish.expiresAt.getTime() <= Date.now() ? 'expired' : null;

  const done = await prisma.wish.updateMany({
    where: { id, authorId: user.id, removedAt: { not: null } },
    // 已实现的还原成 done，别把「已实现」的状态弄丢
    data: {
      status: wish.doneAt || wish.status === 'done' ? 'done' : 'open',
      removedAt: null,
      removedReason: null,
    },
  });
  if (!done.count) {
    return NextResponse.json({ error: '状态刚变了，刷新看看' }, { status: 409 });
  }

  return NextResponse.json({ ok: true, note });
}
