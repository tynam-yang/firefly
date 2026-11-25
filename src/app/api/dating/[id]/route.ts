import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCustomBlockedWords } from '@/lib/blocked-words';
import { trackEvent } from '@/lib/analytics';
import { rejectPublicContent } from '@/lib/public-guard';
import {
  DATING,
  datingDetail,
  datingRejected,
  datingInputRejected,
  datingTextRejected,
  datingUser,
  inspectDatingText,
  myRequestStatus,
  readDatingProfile,
} from '@/lib/dating';

const CHANNEL = { id: 'dating', name: '相亲区' } as const;

// 详情：主人可见联系方式与申请状态；公开的直接给，申请可见的按同意状态给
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

  const parsed = readDatingProfile(body as Record<string, unknown>);
  if (datingInputRejected(parsed)) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  const input = parsed.data;

  const customWords = await getCustomBlockedWords();
  const intro = inspectDatingText(input.intro, customWords, {
    min: DATING.introMin,
    max: DATING.introMax,
  });
  if (datingTextRejected(intro)) {
    return rejectPublicContent(req, user, input.intro, intro, CHANNEL, '编辑');
  }
  const criteria = inspectDatingText(input.criteria, customWords, {
    min: DATING.criteriaMin,
    max: DATING.criteriaMax,
  });
  if (datingTextRejected(criteria)) {
    return rejectPublicContent(req, user, input.criteria, criteria, CHANNEL, '编辑');
  }

  await prisma.datingProfile.update({
    where: { id },
    data: {
      name: input.name,
      avatarUrl: input.avatarUrl,
      gender: input.gender,
      birthMonth: input.birthMonth,
      hometown: input.hometown,
      residence: input.residence,
      education: input.education,
      height: input.height,
      weight: input.weight,
      occupation: input.occupation,
      houseCar: input.houseCar,
      income: input.income,
      maritalStatus: input.maritalStatus,
      family: input.family,
      intro: intro.content,
      criteria: criteria.content,
      contactVisibility: input.contactVisibility,
      wechat: input.contacts.wechat,
      qq: input.contacts.qq,
      phone: input.contacts.phone,
      email: input.contacts.email,
      photos: JSON.stringify(input.photos),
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
