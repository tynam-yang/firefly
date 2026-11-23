import { NextResponse } from 'next/server';
import { markRepliesSeen, wishRejected, wishUser } from '@/lib/wish';

// 打开「我许的」时调用：把回应的红点清掉
export async function POST() {
  const guard = await wishUser();
  if (wishRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  await markRepliesSeen(guard.user.id);
  return NextResponse.json({ ok: true });
}
