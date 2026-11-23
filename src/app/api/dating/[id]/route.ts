import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCustomBlockedWords } from '@/lib/blocked-words';
import { trackEvent } from '@/lib/analytics';
import { rejectPublicContent } from '@/lib/public-guard';
import {
  DATING,
  datingDetail,
  datingRejected,
  datingTextRejected,
  datingUser,
  inspectDatingText,
  isDatingGender,
  myRequestStatus,
  sanitizeContacts,
  sanitizePhotos,
} from '@/lib/dating';

const CHANNEL = { id: 'dating', name: '相亲区' } as const;

// 详情：主人可见联系方式与申请状态；申请人按同意情况看联系方式
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await datingUser();
  if (datingRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;
  const { id } = await params;

  const detail = await datingDetail(id, user.id);
  if (!detail) {
    return NextResponse.json({ error: '这份资料不存在' }, { status: 404 });
  }

  const reqStatus = detail.isOwner ? null : await myRequestStatus(user.id, id);

  return NextResponse.json({ detail, myRequest: reqStatus });
}

// 编辑自己的资料（仅作者）
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await datingUser();
  if (datingRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;
  const { id } = await params;

  const profile = await prisma.datingProfile.findUnique({ where: { id } });
  if (!profile) {
    return NextResponse.json({ error: '这份资料不存在' }, { status: 404 });
  }
  if (profile.authorId !== user.id) {
    return NextResponse.json({ error: '只能编辑自己的资料' }, { status: 403 });
  }
  if (profile.removedAt) {
    return NextResponse.json({ error: '已下架的资料不能编辑' }, { status: 409 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: '请求格式不正确' }, { status: 400 });
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const intro = typeof body.intro === 'string' ? body.intro : '';
  const gender = isDatingGender(body.gender) ? body.gender : 'unknown';
  const ageRaw = body.age === undefined || body.age === null ? null : Number(body.age);
  const age =
    ageRaw !== null && Number.isInteger(ageRaw) && ageRaw >= 18 && ageRaw <= 99 ? ageRaw : null;

  if (name.length < DATING.nameMin || name.length > DATING.nameMax) {
    return NextResponse.json(
      { error: `展示昵称需 ${DATING.nameMin}–${DATING.nameMax} 个字` },
      { status: 400 },
    );
  }

  const contacts = sanitizeContacts(body.contacts);
  const photos = sanitizePhotos(body.photos);

  const customWords = await getCustomBlockedWords();
  const inspected = inspectDatingText(intro, customWords);
  if (datingTextRejected(inspected)) {
    return rejectPublicContent(req, user, intro, inspected, CHANNEL, '编辑');
  }

  await prisma.datingProfile.update({
    where: { id },
    data: {
      name,
      gender,
      age,
      intro: inspected.content,
      wechat: contacts.wechat,
      qq: contacts.qq,
      phone: contacts.phone,
      email: contacts.email,
      photos: JSON.stringify(photos),
    },
  });

  return NextResponse.json({ ok: true });
}

// 下架（撤回）自己的资料
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await datingUser();
  if (datingRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;
  const { id } = await params;

  const profile = await prisma.datingProfile.findUnique({ where: { id } });
  if (!profile) {
    return NextResponse.json({ error: '这份资料不存在' }, { status: 404 });
  }
  if (profile.authorId !== user.id) {
    return NextResponse.json({ error: '只能下架自己的资料' }, { status: 403 });
  }
  if (profile.removedAt) {
    return NextResponse.json({ error: '这份资料已经下架了' }, { status: 409 });
  }

  await prisma.datingProfile.update({
    where: { id },
    data: { status: 'removed', removedAt: new Date(), removedReason: '作者撤回' },
  });

  void trackEvent({ name: 'dating_remove', userId: user.id, guest: false });

  return NextResponse.json({ ok: true });
}
