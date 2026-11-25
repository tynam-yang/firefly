import { NextResponse } from 'next/server';
import { datingRejected, datingUser, markMyRequestsSeen } from '@/lib/dating';

// 打开「收到的申请」列表时上报：入口角标按「打开时间」算未读，看过就不再亮。
// 只动 requestsSeenAt，申请的 pending 状态不变，该处理还得处理。
export async function POST() {
  const guard = await datingUser();
  if (datingRejected(guard)) {
    return NextResponse.json({ guest: true, reason: guard.reason, error: guard.error });
  }
  await markMyRequestsSeen(guard.user.id);
  return NextResponse.json({ ok: true });
}
