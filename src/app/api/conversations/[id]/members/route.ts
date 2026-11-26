import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { ensureWelcomeMessage } from '@/lib/bot';
import { NextResponse } from 'next/server';

// 获取群成员（用于 @ 提及联想）
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const user = await getCurrentUser();

  const conv = await prisma.conversation.findUnique({ where: { id } });
  if (!conv) return NextResponse.json({ error: '会话不存在' }, { status: 404 });

  const member = await prisma.groupMember.findUnique({
    where: { conversationId_userId: { conversationId: id, userId: user.id } },
  });

  if (!member) {
    // 只有两个人的群视为私聊，其他人不可查看或加入
    const memberCount = await prisma.groupMember.count({
      where: { conversationId: id },
    });
    if (memberCount === 2) {
      return NextResponse.json({ error: '这是私聊，无权访问' }, { status: 403 });
    }
    // 公开群自动加入，其余拒绝
    if (conv.type === 'group' && conv.isPublic && !conv.requireApprove) {
      await prisma.groupMember.create({
        data: { conversationId: id, userId: user.id, role: 'member' },
      });
      // 新成员入群欢迎（仅公共大群生效，幂等）
      await ensureWelcomeMessage(id, user.id, user.name).catch(() => {});
    } else {
      return NextResponse.json({ error: '无权访问' }, { status: 403 });
    }
  }

  const members = await prisma.groupMember.findMany({
    where: { conversationId: id },
    // 带上 botKind：陪聊机器人（ambient）在前台按真人展示，不显示机器人徽标
    include: {
      user: { select: { id: true, name: true, avatar: true, isBot: true, botKind: true } },
    },
    // 机器人排在最前，避免成员数超过 take 上限时被截断掉
    orderBy: [{ user: { isBot: 'desc' } }, { joinedAt: 'asc' }],
    take: 200,
  });

  return NextResponse.json(members.map((m) => m.user));
}
