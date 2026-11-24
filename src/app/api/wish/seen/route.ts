import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { markHelpedSeen, markRepliesSeen, wishRejected, wishUser } from '@/lib/wish';

// 打开「我许的」/「我帮的」时调用：把对应入口的角标清掉
// 不传 kind 时按「我许的」处理，兼容旧调用
export async function POST(req: NextRequest) {
  const guard = await wishUser();
  if (wishRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const body = await req.json().catch(() => null);
  if (body?.kind === 'helped') {
    await markHelpedSeen(guard.user.id);
  } else {
    await markRepliesSeen(guard.user.id);
  }
  return NextResponse.json({ ok: true });
}
