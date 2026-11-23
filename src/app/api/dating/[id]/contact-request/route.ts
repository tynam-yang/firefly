import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { datingRejected, datingUser } from '@/lib/dating';

// 申请查看联系方式：对同一资料只能申请一次
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await datingUser();
  if (datingRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;
  const { id } = await params;

  const profile = await prisma.datingProfile.findUnique({
    where: { id },
    select: { id: true, authorId: true, status: true, removedAt: true, hiddenAt: true },
  });
  if (!profile) {
    return NextResponse.json({ error: '这份资料不存在' }, { status: 404 });
  }
  if (profile.authorId === user.id) {
    return NextResponse.json({ error: '这是你自己的资料，不用申请' }, { status: 403 });
  }
  if (profile.removedAt) {
    return NextResponse.json({ error: '这份资料已下架' }, { status: 403 });
  }
  if (profile.status !== 'open') {
    return NextResponse.json({ error: '这份资料已不可申请' }, { status: 409 });
  }

  try {
    await prisma.datingContactRequest.create({
      data: { profileId: id, requesterId: user.id },
    });
  } catch {
    return NextResponse.json({ error: '你已经申请过了，等主人回复吧' }, { status: 409 });
  }

  return NextResponse.json({ ok: true });
}
