import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { publish } from '@/lib/realtime';

// 撤回窗口：普通用户只能撤回自己 2 分钟内发送的消息
const RECALL_WINDOW_MS = 2 * 60 * 1000;

// 撤回消息：最高权限可撤回任意消息；普通用户仅限自己的 2 分钟内消息
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (user.banned) {
    return NextResponse.json({ error: '账号已被封禁' }, { status: 403 });
  }

  const { id } = await params;

  // 群聊消息
  const groupMessage = await prisma.message.findUnique({ where: { id } });
  if (groupMessage) {
    if (!user.isSuperAdmin) {
      if (groupMessage.senderId !== user.id) {
        return NextResponse.json({ error: '只能撤回自己发送的消息' }, { status: 403 });
      }
      if (Date.now() - new Date(groupMessage.createdAt).getTime() > RECALL_WINDOW_MS) {
        return NextResponse.json({ error: '只能撤回 2 分钟内发送的消息' }, { status: 403 });
      }
    }

    await prisma.$transaction([
      // 先解除其他消息对它的引用，避免外键约束阻止删除
      prisma.message.updateMany({ where: { replyToId: id }, data: { replyToId: null } }),
      prisma.message.delete({ where: { id } }),
    ]);

    publish({ type: 'message', conversationId: groupMessage.conversationId });
    return NextResponse.json({ ok: true, conversationId: groupMessage.conversationId });
  }

  // 私聊消息
  const privateMessage = await prisma.privateMessage.findUnique({ where: { id } });
  if (!privateMessage) {
    return NextResponse.json({ error: '消息不存在或已被撤回' }, { status: 404 });
  }

  if (!user.isSuperAdmin) {
    if (privateMessage.senderId !== user.id) {
      return NextResponse.json({ error: '只能撤回自己发送的消息' }, { status: 403 });
    }
    if (Date.now() - new Date(privateMessage.createdAt).getTime() > RECALL_WINDOW_MS) {
      return NextResponse.json({ error: '只能撤回 2 分钟内发送的消息' }, { status: 403 });
    }
  }

  await prisma.$transaction([
    prisma.privateMessage.updateMany({
      where: { replyToId: id },
      data: { replyToId: null },
    }),
    prisma.privateMessage.delete({ where: { id } }),
  ]);

  publish({ type: 'message', conversationId: privateMessage.conversationId });
  return NextResponse.json({ ok: true, conversationId: privateMessage.conversationId });
}
