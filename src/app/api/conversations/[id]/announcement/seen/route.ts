import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { NextResponse } from 'next/server';

// 标记群公告已读：记录该成员查看公告的时间到服务端。
// 只存在本地（localStorage）时，换设备 / 清缓存 / 预览内嵌等场景会丢，导致重启后红点复现。
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  const { id } = await params;

  const member = await prisma.groupMember.findUnique({
    where: { conversationId_userId: { conversationId: id, userId: user.id } },
    select: { id: true },
  });
  if (!member) {
    return NextResponse.json({ error: '未加入该群' }, { status: 403 });
  }

  const seenAt = new Date();
  // 原生 SQL：这一列是后加的，类型化 update 要等 Prisma Client 重新生成后才认识它
  await prisma.$executeRawUnsafe(
    'UPDATE "GroupMember" SET "announcementSeenAt" = ? WHERE "conversationId" = ? AND "userId" = ?',
    seenAt,
    id,
    user.id,
  );

  return NextResponse.json({ ok: true, seenAt });
}
