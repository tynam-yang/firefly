import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { wishRejected, wishUser } from '@/lib/wish';

// 作者撤回还没被回应的愿望：不删记录，只下架，保留追溯链
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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
    return NextResponse.json({ error: '只能撤回自己许的愿望' }, { status: 403 });
  }
  if (wish.removedAt) {
    return NextResponse.json({ error: '这个愿望已经收回了' }, { status: 409 });
  }
  if (wish.status !== 'open') {
    return NextResponse.json({ error: '已经实现的愿望不用撤回' }, { status: 409 });
  }

  await prisma.wish.update({
    where: { id },
    data: { status: 'removed', removedAt: new Date(), removedReason: '作者撤回', unseenReplies: 0 },
  });

  return NextResponse.json({ ok: true });
}
