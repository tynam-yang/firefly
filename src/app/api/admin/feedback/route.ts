import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';

const PAGE_SIZE = 20;

// 反馈/举报列表（管理后台）
export async function GET(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status');
  const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10) || 1);

  const where = status === 'pending' || status === 'replied' ? { status } : {};

  const [total, pendingCount, items] = await Promise.all([
    prisma.feedback.count({ where }),
    prisma.feedback.count({ where: { status: 'pending' } }),
    prisma.feedback.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        user: { select: { id: true, name: true, isGuest: true, banned: true } },
      },
    }),
  ]);

  return NextResponse.json({
    total,
    page,
    pendingCount,
    items: items.map((f) => ({
      id: f.id,
      type: f.type,
      title: f.title,
      content: f.content,
      imageUrl: f.imageUrl,
      status: f.status,
      reply: f.reply,
      replyAt: f.replyAt,
      createdAt: f.createdAt,
      user: f.user,
    })),
  });
}

// 后台回复反馈 / 举报
export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const id = (body?.id ?? '').trim();
  const reply = (body?.reply ?? '').trim();

  if (!id) {
    return NextResponse.json({ error: '缺少 ID' }, { status: 400 });
  }
  if (reply.length < 1 || reply.length > 1000) {
    return NextResponse.json({ error: '回复内容需在 1~1000 字之间' }, { status: 400 });
  }

  const item = await prisma.feedback.update({
    where: { id },
    data: { reply, replyAt: new Date(), status: 'replied' },
  });

  return NextResponse.json({ id: item.id, status: item.status });
}
