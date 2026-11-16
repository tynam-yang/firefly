import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { NextResponse } from 'next/server';

// 待我审批的入群申请
export async function GET() {
  const user = await getCurrentUser();

  const invites = await prisma.groupInvite.findMany({
    where: {
      status: 'pending',
      conversation: {
        members: {
          some: { userId: user.id, role: { in: ['owner', 'admin'] } },
        },
      },
    },
    include: {
      conversation: true,
      joiner: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json(
    invites.map((i) => ({
      id: i.id,
      conversationId: i.conversationId,
      conversationName: i.conversation.name,
      joiner: { id: i.joiner.id, name: i.joiner.name, avatar: i.joiner.avatar },
      createdAt: i.createdAt,
    })),
  );
}
