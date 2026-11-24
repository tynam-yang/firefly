import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCustomBlockedWords } from '@/lib/blocked-words';
import { trackEvent } from '@/lib/analytics';
import { rejectDriftContent } from '@/lib/drift-guard';
import {
  DRIFT,
  checkThrowAllowed,
  countTodayFishes,
  countTodayReports,
  countTodayThrows,
  driftLists,
  driftRejected,
  driftTextRejected,
  driftUser,
  inspectDriftText,
  sweepExpired,
  unseenFishedCount,
  unseenReplyCount,
} from '@/lib/drift';

export async function GET() {
  const guard = await driftUser();

  if (driftRejected(guard)) {
    // 游客 / 下班时间：只返回能公开的部分，不泄露任何瓶子的内容
    return NextResponse.json({
      guest: true,
      rules: {
        minLength: DRIFT.minLength,
        maxLength: DRIFT.maxLength,
        dailyThrows: DRIFT.dailyThrows,
        dailyFishes: DRIFT.dailyFishes,
      },
      error: guard.error,
      reason: guard.reason,
    });
  }

  const userId = guard.user.id;
  const [thrown, fished, reports, lists, unseen, unseenFished] = await Promise.all([
    countTodayThrows(userId),
    countTodayFishes(userId),
    countTodayReports(userId),
    driftLists(userId),
    unseenReplyCount(userId),
    unseenFishedCount(userId),
  ]);

  return NextResponse.json({
    guest: false,
    rules: {
      minLength: DRIFT.minLength,
      maxLength: DRIFT.maxLength,
      dailyThrows: DRIFT.dailyThrows,
      dailyFishes: DRIFT.dailyFishes,
    },
    today: { thrown, fished, reports },
    unseenReplies: unseen,
    unseenFished,
    ...lists,
  });
}

// 投放一瓶：内容检查不过关的直接拒绝，不落库
export async function POST(req: NextRequest) {
  const guard = await driftUser();
  if (driftRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;

  const body = await req.json().catch(() => null);
  const raw = typeof body?.content === 'string' ? body.content : '';

  const customWords = await getCustomBlockedWords();
  const inspected = inspectDriftText(raw, customWords);
  if (driftTextRejected(inspected)) {
    return rejectDriftContent(req, user, raw, inspected, '投放');
  }

  const rejected = await checkThrowAllowed(user.id, inspected.content);
  if (rejected) {
    return NextResponse.json({ error: rejected }, { status: 429 });
  }

  const bottle = await prisma.driftBottle.create({
    data: {
      authorId: user.id,
      content: inspected.content,
      riskLevel: inspected.riskLevel,
      expiresAt: new Date(Date.now() + DRIFT.expireDays * 24 * 3600_000),
    },
    select: { id: true, content: true, createdAt: true, expiresAt: true },
  });

  // 顺手清掉过期未捞的瓶子，不需要额外的定时任务
  void sweepExpired();
  void trackEvent({ name: 'bottle_throw', userId: user.id, guest: false });

  return NextResponse.json({ ok: true, bottle });
}
