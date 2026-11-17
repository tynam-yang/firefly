import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { publish } from '@/lib/realtime';
import { NextRequest, NextResponse } from 'next/server';

// 加入群聊（公开群直接加入，需要审批的群生成申请）
export async function PATCH(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  const { id } = await params;
  const conv = await prisma.conversation.findUnique({ where: { id } });
  if (!conv || conv.deletedAt || conv.type !== 'group') {
    return NextResponse.json({ error: '群聊不存在' }, { status: 404 });
  }
  if (conv.banned) {
    return NextResponse.json({ error: '该群聊已被封禁，无法加入' }, { status: 403 });
  }

  const member = await prisma.groupMember.findUnique({
    where: { conversationId_userId: { conversationId: id, userId: user.id } },
  });
  if (member) {
    // 已加入但被隐藏/删除过：重新加入时恢复显示
    if (member.hiddenAt) {
      await prisma.groupMember.update({
        where: { conversationId_userId: { conversationId: id, userId: user.id } },
        data: { hiddenAt: null },
      });
    }
    return NextResponse.json({ ok: true, joined: true });
  }

  // 只有两个人的群视为私聊，其他人不能加入
  const memberCount = await prisma.groupMember.count({ where: { conversationId: id } });
  if (memberCount === 2) {
    return NextResponse.json({ error: '这是私聊，其他人无法加入' }, { status: 403 });
  }

  if (conv.requireApprove) {
    const pending = await prisma.groupInvite.findFirst({
      where: { conversationId: id, joinerId: user.id, status: 'pending' },
    });
    if (!pending) {
      const ownerMember = await prisma.groupMember.findFirst({
        where: { conversationId: id, role: 'owner' },
      });
      await prisma.groupInvite.create({
        data: {
          conversationId: id,
          inviterId: ownerMember?.userId ?? conv.ownerId ?? user.id,
          joinerId: user.id,
          status: 'pending',
        },
      });
    }
    // 通知群主/管理员：有新的入群申请待处理
    publish({ type: 'pending' });
    return NextResponse.json({ ok: true, needApprove: true });
  }

  await prisma.groupMember.create({
    data: { conversationId: id, userId: user.id, role: 'member' },
  });
  // 成员变动后同步刷新在线用户的会话信息
  publish({ type: 'conversation' });
  return NextResponse.json({ ok: true, joined: true });
}

// 从我的会话列表删除（仅隐藏，不影响对方）
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  const { id } = await params;
  const conv = await prisma.conversation.findUnique({ where: { id } });
  if (!conv || conv.deletedAt) {
    return NextResponse.json({ error: '会话不存在' }, { status: 404 });
  }

  // 只有已加入的会话才能删除；未加入的公开群不能被塞进成员表
  const isMember = await prisma.groupMember.findFirst({
    where: { conversationId: id, userId: user.id },
  });
  if (!isMember) {
    return NextResponse.json({ error: '请先加入群聊' }, { status: 403 });
  }

  await prisma.groupMember.update({
    where: { conversationId_userId: { conversationId: id, userId: user.id } },
    data: { hiddenAt: new Date(), pinnedAt: null },
  });

  // 同一账号的其他在线端也同步移除该会话
  publish({ type: 'conversation' });

  return NextResponse.json({ ok: true });
}
