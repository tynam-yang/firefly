import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { driftUser, driftRejected } from '@/lib/drift';

// 作者撤回：只允许在还漂着的时候撤回，被捞走之后撤回会让对方的回信无处可去
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await driftUser();
  if (driftRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const { id } = await params;

  const bottle = await prisma.driftBottle.findUnique({
    where: { id },
    select: { authorId: true, status: true, removedAt: true },
  });
  if (!bottle) {
    return NextResponse.json({ error: '瓶子不存在' }, { status: 404 });
  }
  if (bottle.authorId !== guard.user.id) {
    return NextResponse.json({ error: '只能撤回自己投的瓶子' }, { status: 403 });
  }
  if (bottle.removedAt) {
    return NextResponse.json({ error: '瓶子已经不在海里了' }, { status: 409 });
  }
  if (bottle.status !== 'pool') {
    return NextResponse.json(
      { error: '瓶子已经被捞走了，撤不回来了' },
      { status: 409 },
    );
  }

  await prisma.driftBottle.update({
    where: { id },
    data: {
      status: 'removed',
      removedAt: new Date(),
      removedReason: '作者撤回',
    },
  });

  return NextResponse.json({ ok: true });
}
