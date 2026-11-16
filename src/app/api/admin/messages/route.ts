import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';

const MESSAGE_LIMIT = 1000;

// 指定群的完整会话内容（仅在触发风险预警后由后台取证查看）
export async function GET(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const conversationId = (searchParams.get('conversationId') ?? '').trim();
  if (!conversationId) {
    return NextResponse.json({ error: '缺少群 ID' }, { status: 400 });
  }

  const conv = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: { id: true, name: true, type: true, banned: true },
  });
  if (!conv || conv.type !== 'group') {
    return NextResponse.json({ error: '群聊不存在' }, { status: 404 });
  }

  const [total, messages] = await Promise.all([
    prisma.message.count({ where: { conversationId } }),
    prisma.message.findMany({
      where: { conversationId },
      include: { sender: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: MESSAGE_LIMIT,
    }),
  ]);

  return NextResponse.json({
    conversation: conv,
    total,
    messages: messages.reverse().map((m) => ({
      id: m.id,
      content: m.content,
      imageUrl: m.imageUrl,
      createdAt: m.createdAt,
      sender: m.sender,
    })),
  });
}

// 删除单条群消息
export async function DELETE(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: '缺少消息 ID' }, { status: 400 });
  }

  await prisma.message.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
