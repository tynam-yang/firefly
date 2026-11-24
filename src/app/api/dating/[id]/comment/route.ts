import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCustomBlockedWords } from '@/lib/blocked-words';
import { trackEvent } from '@/lib/analytics';
import { rejectPublicContent } from '@/lib/public-guard';
import {
  DATING,
  countTodayComments,
  datingRejected,
  datingTextRejected,
  datingUser,
  inspectDatingText,
} from '@/lib/dating';

const CHANNEL = { id: 'dating', name: '相亲区' } as const;

// 公开留言
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await datingUser();
  if (datingRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;
  const { id } = await params;

  const profile = await prisma.datingProfile.findUnique({
    where: { id },
    select: { id: true, authorId: true, status: true, removedAt: true, hiddenAt: true },
  });
  if (!profile) {
    return NextResponse.json({ error: '这份资料不存在' }, { status: 404 });
  }
  if (profile.removedAt) {
    return NextResponse.json({ error: '这份资料已下架' }, { status: 403 });
  }
  if (profile.hiddenAt) {
    return NextResponse.json({ error: '这份资料因举报过多已被隐藏' }, { status: 403 });
  }
  if (profile.status !== 'open') {
    return NextResponse.json({ error: '这份资料已不可留言' }, { status: 409 });
  }

  const today = await countTodayComments(user.id);
  if (today >= DATING.dailyComments) {
    return NextResponse.json(
      { error: `一天最多留言 ${DATING.dailyComments} 次，明天再来吧` },
      { status: 429 },
    );
  }

  const body = await req.json().catch(() => null);
  const raw = typeof body?.content === 'string' ? body.content : '';

  const customWords = await getCustomBlockedWords();
  const inspected = inspectDatingText(raw, customWords);
  if (datingTextRejected(inspected)) {
    return rejectPublicContent(req, user, raw, inspected, CHANNEL, '留言');
  }

  const comment = await prisma.datingComment.create({
    data: {
      profileId: id,
      authorId: user.id,
      content: inspected.content,
      riskLevel: inspected.riskLevel,
    },
  });

  void trackEvent({ name: 'dating_comment', userId: user.id, guest: false });

  return NextResponse.json({ ok: true, comment: { id: comment.id, content: inspected.content } });
}
