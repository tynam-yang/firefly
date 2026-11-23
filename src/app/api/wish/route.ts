import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCustomBlockedWords } from '@/lib/blocked-words';
import { trackEvent } from '@/lib/analytics';
import { rejectPublicContent } from '@/lib/public-guard';
import {
  WISH,
  WISH_CATEGORIES,
  checkWishAllowed,
  countTodayHelps,
  countTodayReports,
  countTodayWishes,
  helpedWishes,
  inspectWishText,
  isWishCategory,
  myWishes,
  sweepExpired,
  unseenReplyCount,
  wallWishes,
  wishRejected,
  wishTextRejected,
  wishUser,
} from '@/lib/wish';

const CHANNEL = { id: 'wishing-wall', name: '许愿墙' } as const;

function rules() {
  return {
    minLength: WISH.minLength,
    maxLength: WISH.maxLength,
    dailyWishes: WISH.dailyWishes,
    dailyHelps: WISH.dailyHelps,
    categories: WISH_CATEGORIES.map((c) => ({ value: c.value, label: c.label, hint: c.hint })),
  };
}

export async function GET() {
  const guard = await wishUser();

  if (wishRejected(guard)) {
    // 游客 / 下班时间：只返回能公开的部分，不泄露任何愿望内容
    return NextResponse.json({
      guest: true,
      rules: rules(),
      error: guard.error,
      reason: guard.reason,
    });
  }

  const userId = guard.user.id;
  const [wishes, todayWishes, todayHelps, todayReports, mine, helped, unseen] = await Promise.all([
    wallWishes(userId),
    countTodayWishes(userId),
    countTodayHelps(userId),
    countTodayReports(userId),
    myWishes(userId),
    helpedWishes(userId),
    unseenReplyCount(userId),
  ]);

  return NextResponse.json({
    guest: false,
    rules: rules(),
    today: { wishes: todayWishes, helps: todayHelps, reports: todayReports },
    unseenReplies: unseen,
    wishes,
    mine,
    helped,
  });
}

// 许一个愿望：内容检查不过关的直接拒绝，不落库
export async function POST(req: NextRequest) {
  const guard = await wishUser();
  if (wishRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;

  const body = await req.json().catch(() => null);
  const raw = typeof body?.content === 'string' ? body.content : '';
  const category = isWishCategory(body?.category) ? body.category : 'other';

  const customWords = await getCustomBlockedWords();
  const inspected = inspectWishText(raw, customWords);
  if (wishTextRejected(inspected)) {
    return rejectPublicContent(req, user, raw, inspected, CHANNEL, '许愿');
  }

  const rejected = await checkWishAllowed(user.id, inspected.content);
  if (rejected) {
    return NextResponse.json({ error: rejected }, { status: 429 });
  }

  const wish = await prisma.wish.create({
    data: {
      authorId: user.id,
      content: inspected.content,
      category,
      riskLevel: inspected.riskLevel,
      expiresAt: new Date(Date.now() + WISH.expireDays * 24 * 3600_000),
    },
    select: { id: true, content: true, category: true, createdAt: true, expiresAt: true },
  });

  // 顺手清掉过期未回应的愿望，不需要额外的定时任务
  void sweepExpired();
  void trackEvent({ name: 'wish_post', userId: user.id, guest: false });

  return NextResponse.json({ ok: true, wish });
}
