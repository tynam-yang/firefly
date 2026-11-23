import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCustomBlockedWords } from '@/lib/blocked-words';
import { trackEvent } from '@/lib/analytics';
import { rejectDriftContent } from '@/lib/drift-guard';
import { driftUser, inspectDriftText, driftRejected, driftTextRejected } from '@/lib/drift';

// 回信：只有捞到这一瓶的人能回，且每条只能回一次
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
    select: {
      id: true,
      fishedById: true,
      status: true,
      reply: true,
      hiddenAt: true,
      removedAt: true,
    },
  });

  if (!bottle) {
    return NextResponse.json({ error: '瓶子不存在' }, { status: 404 });
  }
  if (bottle.fishedById !== user.id) {
    return NextResponse.json({ error: '只能回复自己捞到的瓶子' }, { status: 403 });
  }
  if (bottle.removedAt) {
    return NextResponse.json({ error: '这只瓶子已被下架' }, { status: 403 });
  }
  if (bottle.hiddenAt) {
    return NextResponse.json({ error: '这只瓶子因举报过多已被隐藏' }, { status: 403 });
  }
  if (bottle.reply) {
    return NextResponse.json({ error: '已经回过信了' }, { status: 409 });
  }

  const body = await req.json().catch(() => null);
  const raw = typeof body?.content === 'string' ? body.content : '';

  const customWords = await getCustomBlockedWords();
  const inspected = inspectDriftText(raw, customWords);
  if (driftTextRejected(inspected)) {
    return rejectDriftContent(req, user, raw, inspected, '回复');
  }

  // 带上 reply: null 做前置条件，避免并发重复写入
  const updated = await prisma.driftBottle.updateMany({
    where: { id, fishedById: user.id, reply: null },
    data: { reply: inspected.content, repliedAt: new Date() },
  });
  if (updated.count === 0) {
    return NextResponse.json({ error: '已经回过信了' }, { status: 409 });
  }

  void trackEvent({ name: 'bottle_reply', userId: user.id, guest: false });

  return NextResponse.json({ ok: true, reply: inspected.content });
}
