import { NextResponse } from 'next/server';
import { driftUser, driftRejected, markFishedSeen } from '@/lib/drift';

// 打开「我捞的」时，把捞到的瓶子标记为已查看，入口红点随之消失
export async function POST() {
  const guard = await driftUser();
  if (driftRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const marked = await markFishedSeen(guard.user.id);
  return NextResponse.json({ ok: true, marked });
}
