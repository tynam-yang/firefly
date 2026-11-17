import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { publish } from '@/lib/realtime';
import { NextRequest, NextResponse } from 'next/server';

// 萤火虫大群公告只能由后台发布
const PUBLIC_GROUP_ID = 'public-firefly';
const ANNOUNCEMENT_MAX_LENGTH = 500;

// 发布 / 更新群公告：仅群主与管理员可操作，每个群只保留一条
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
    return NextResponse.json(
      { error: '萤火虫大群公告请由后台发布' },
      { status: 403 },
    );
  }

  const membership = await prisma.groupMember.findUnique({
    where: { conversationId_userId: { conversationId: id, userId: user.id } },
    select: { role: true },
  });
  if (!membership || (membership.role !== 'owner' && membership.role !== 'admin')) {
    return NextResponse.json({ error: '只有群主或管理员可以发布公告' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (!content) {
    return NextResponse.json({ error: '公告内容不能为空' }, { status: 400 });
  }
  if (content.length > ANNOUNCEMENT_MAX_LENGTH) {
    return NextResponse.json(
      { error: `公告最多 ${ANNOUNCEMENT_MAX_LENGTH} 个字` },
      { status: 400 },
    );
  }

  const updated = await prisma.conversation.update({
    where: { id },
    data: {
      announcement: content,
      announcementAt: new Date(),
      announcementBy: user.name,
    },
    select: { announcement: true, announcementAt: true, announcementBy: true },
  });

  // 推送公告变更，群成员无需刷新页面即可看到新公告
  publish({ type: 'conversation' });

  return NextResponse.json({ ok: true, ...updated });
}
