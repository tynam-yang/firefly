import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';

// 提交问题反馈 / 举报
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user.id) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }
  if (user.banned) {
    return NextResponse.json({ error: '账号已被封禁' }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const type = body?.type === 'report' ? 'report' : 'feedback';
  const title = (body?.title ?? '').trim();
  const content = (body?.content ?? '').trim();
  const imageUrl = (body?.imageUrl ?? '').trim() || null;

  if (title.length < 2 || title.length > 50) {
    return NextResponse.json({ error: '标题需在 2~50 字之间' }, { status: 400 });
  }
  if (content.length < 5 || content.length > 2000) {
    return NextResponse.json({ error: '描述需在 5~2000 字之间' }, { status: 400 });
  }

  const item = await prisma.feedback.create({
    data: { userId: user.id, type, title, content, imageUrl },
  });

  return NextResponse.json({ id: item.id, createdAt: item.createdAt });
}

// 我的反馈记录（含后台回复）
export async function GET() {
  const user = await getCurrentUser();
  if (!user.id) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const items = await prisma.feedback.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: {
      id: true,
      type: true,
      title: true,
      content: true,
      imageUrl: true,
      status: true,
      reply: true,
      replyAt: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ items });
}
