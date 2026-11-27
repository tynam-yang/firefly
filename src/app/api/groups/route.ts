import { prisma } from '@/lib/prisma';
import { NextRequest, NextResponse } from 'next/server';

// 搜索/浏览公开群聊
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const query = searchParams.get('q') ?? '';

  const groups = await prisma.conversation.findMany({
    where: {
      type: 'group',
      isPublic: true,
      deletedAt: null,
      // 被封禁的群不再出现在发现群列表里
      banned: false,
      name: { contains: query },
    },
    include: {
      members: {
        select: { userId: true },
      },
    },
    orderBy: { updatedAt: 'desc' },
    take: 100,
  });

  // 只有两个人的群视为私聊，不进入可发现列表
  return NextResponse.json(
    groups
      .filter((g) => g.members.length !== 2)
      .slice(0, 50)
      .map((g) => ({
        id: g.id,
        name: g.name,
        description: g.description,
        requireApprove: g.requireApprove,
        memberCount: g.members.length,
        isPublic: g.isPublic,
      })),
  );
}
