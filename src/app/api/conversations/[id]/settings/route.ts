import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { publish } from '@/lib/realtime';
import { NextRequest, NextResponse } from 'next/server';

// 萤火虫大群是系统群，设置只在后台调整
const PUBLIC_GROUP_ID = 'public-firefly';
const NAME_MAX_LENGTH = 30;
const DESCRIPTION_MAX_LENGTH = 120;

// 群设置：群主可修改自己创建的群的名称、简介、是否公开、加入是否需审批
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (user.banned) {
    return NextResponse.json({ error: '账号已被封禁' }, { status: 403 });
  }

  const { id } = await params;
  const conv = await prisma.conversation.findUnique({ where: { id } });
  if (!conv || conv.type !== 'group' || conv.deletedAt) {
    return NextResponse.json({ error: '群聊不存在' }, { status: 404 });
  }
  if (id === PUBLIC_GROUP_ID) {
    return NextResponse.json({ error: '萤火虫大群的设置请由后台调整' }, { status: 403 });
  }

  const membership = await prisma.groupMember.findUnique({
    where: { conversationId_userId: { conversationId: id, userId: user.id } },
    select: { role: true },
  });
  if (!membership || membership.role !== 'owner') {
    return NextResponse.json({ error: '只有群主可以修改群设置' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const data: {
    name?: string;
    description?: string;
    isPublic?: boolean;
    requireApprove?: boolean;
  } = {};

  if (typeof body.name === 'string') {
    const name = body.name.trim();
    if (name.length < 2) {
      return NextResponse.json({ error: '群名至少 2 个字' }, { status: 400 });
    }
    if (name.length > NAME_MAX_LENGTH) {
      return NextResponse.json({ error: `群名最多 ${NAME_MAX_LENGTH} 个字` }, { status: 400 });
    }
    data.name = name;
  }

  if (typeof body.description === 'string') {
    const description = body.description.trim();
    if (description.length > DESCRIPTION_MAX_LENGTH) {
      return NextResponse.json(
        { error: `群简介最多 ${DESCRIPTION_MAX_LENGTH} 个字` },
        { status: 400 },
      );
    }
    data.description = description;
  }

  if (typeof body.isPublic === 'boolean') data.isPublic = body.isPublic;
  if (typeof body.requireApprove === 'boolean') data.requireApprove = body.requireApprove;

  // 非公开群无需审批：两个开关联动，避免出现「私密但需审批」的矛盾状态
  const nextPublic = data.isPublic ?? conv.isPublic;
  if (!nextPublic) data.requireApprove = false;

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: '没有需要修改的内容' }, { status: 400 });
  }

  const updated = await prisma.conversation.update({
    where: { id },
    data,
    select: {
      id: true,
      name: true,
      description: true,
      isPublic: true,
      requireApprove: true,
    },
  });

  // 通知在线成员刷新会话信息（群名会显示在列表与聊天头部）
  publish({ type: 'conversation' });

  return NextResponse.json({ ok: true, ...updated });
}
