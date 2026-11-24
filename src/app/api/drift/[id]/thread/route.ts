import { NextResponse } from 'next/server';
import { driftUser, driftRejected, driftThread } from '@/lib/drift';

// 瓶子往来记录：参与双方可读，打开即把对方消息标记为已读
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await driftUser();
  if (driftRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const { id } = await params;

  const thread = await driftThread(id, guard.user.id);
  if (!thread) {
    return NextResponse.json({ error: '瓶子不存在或无权限查看' }, { status: 404 });
  }
  return NextResponse.json(thread);
}
