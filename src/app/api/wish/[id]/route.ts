import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { SELF_REMOVED_REASON, wishRejected, wishUser } from '@/lib/wish';

// 作者下架自己的愿望：不删记录，只从大厅撤下来，保留追溯链。
// 下架是可逆的，上架走 POST /api/wish/[id]/restore。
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
    return NextResponse.json({ error: '只能下架自己许的愿望' }, { status: 403 });
  }
  if (wish.removedAt) {
    return NextResponse.json({ error: '这个愿望已经下架了' }, { status: 409 });
  }

  // 上下架只跟「在不在墙上」有关，跟有没有实现无关：已实现的也能下架。
  // status 落成 removed 只为让管理端仍能按状态筛到它；doneAt 原样留着，
  // 重新上架时按 doneAt 是否为空还原成 done / open。
  // 条件更新：连点两次时第二次匹配不到，不会把 removedAt 覆盖成新时间
  const done = await prisma.wish.updateMany({
    where: { id, authorId: user.id, removedAt: null },
    data: {
      status: 'removed',
      removedAt: new Date(),
      removedReason: SELF_REMOVED_REASON,
      unseenReplies: 0,
    },
  });
  if (!done.count) {
    return NextResponse.json({ error: '状态刚变了，刷新看看' }, { status: 409 });
  }

  return NextResponse.json({ ok: true });
}
