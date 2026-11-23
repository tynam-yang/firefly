import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { datingRejected, datingUser } from '@/lib/dating';

// 主人处理「查看联系方式」申请：同意 / 拒绝
export async function POST(req: NextRequest, { params }: { params: Promise<{ rid: string }> }) {
  const guard = await datingUser();
  if (datingRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;
  const { rid } = await params;

  const request = await prisma.datingContactRequest.findUnique({ where: { id: rid } });
  if (!request) {
    return NextResponse.json({ error: '这条申请不存在' }, { status: 404 });
  }

  const profile = await prisma.datingProfile.findUnique({ where: { id: request.profileId } });
  if (!profile || profile.authorId !== user.id) {
    return NextResponse.json({ error: '只能处理自己资料的申请' }, { status: 403 });
  }
  if (request.status !== 'pending') {
    return NextResponse.json({ error: '这条申请已经处理过了' }, { status: 409 });
  }

  const body = await req.json().catch(() => null);
  const action = body?.action;
  if (action !== 'approve' && action !== 'reject') {
    return NextResponse.json({ error: '请选择同意或拒绝' }, { status: 400 });
  }

  await prisma.datingContactRequest.update({
    where: { id: rid },
    data: {
      status: action === 'approve' ? 'approved' : 'rejected',
      respondedAt: new Date(),
    },
  });

  return NextResponse.json({ ok: true, action });
}
