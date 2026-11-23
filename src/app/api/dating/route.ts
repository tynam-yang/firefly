import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCustomBlockedWords } from '@/lib/blocked-words';
import { trackEvent } from '@/lib/analytics';
import { rejectPublicContent } from '@/lib/public-guard';
import {
  DATING,
  datingList,
  datingRejected,
  datingTextRejected,
  datingUser,
  inspectDatingText,
  isDatingGender,
  sanitizeContacts,
  sanitizePhotos,
} from '@/lib/dating';

const CHANNEL = { id: 'dating', name: '相亲区' } as const;

// 大厅列表：展示中的资料，联系方式一律不下发
export async function GET() {
  const guard = await datingUser();
  if (datingRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const list = await datingList(guard.user.id);
  return NextResponse.json({ list, maxPhotos: DATING.maxPhotos });
}

// 发布资料：昵称、性别、年龄、简介、联系方式（可选）、照片（可选，≤5 张）
export async function POST(req: NextRequest) {
  const guard = await datingUser();
  if (datingRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;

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
    return rejectPublicContent(req, user, intro, inspected, CHANNEL, '发布');
  }

  // 每人最多同时保留几份展示中的资料
  const activeCount = await prisma.datingProfile.count({
    where: { authorId: user.id, status: 'open', removedAt: null },
  });
  if (activeCount >= DATING.maxProfiles) {
    return NextResponse.json(
      { error: `最多同时发布 ${DATING.maxProfiles} 份资料，请先下架旧的` },
      { status: 429 },
    );
  }

  const profile = await prisma.datingProfile.create({
    data: {
      authorId: user.id,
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

  void trackEvent({ name: 'dating_create', userId: user.id, guest: false });

  return NextResponse.json({ ok: true, id: profile.id });
}
