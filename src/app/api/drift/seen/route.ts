import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { driftUser, driftRejected, markThreadSeen } from '@/lib/drift';

// 作者打开「我丢的」时，把对方消息标记为已读，入口红点随之消失
export async function POST() {
  const guard = await driftUser();
  if (driftRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const result = await prisma.driftBottle.updateMany({
    where: {
      authorId: guard.user.id,
      reply: { not: null },
      replySeenAt: null,
    },
    data: { replySeenAt: new Date() },
  });
  await markThreadSeen(guard.user.id, 'author');

  return NextResponse.json({ ok: true, marked: result.count });
}
