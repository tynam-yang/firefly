import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCustomBlockedWords } from '@/lib/blocked-words';
import { trackEvent } from '@/lib/analytics';
import { rejectPublicContent } from '@/lib/public-guard';
import {
  DATING,
  DATING_EDUCATIONS,
  DATING_MARITAL,
  datingList,
  datingRejected,
  datingInputRejected,
  datingTextRejected,
  datingUser,
  inspectDatingText,
  readDatingProfile,
} from '@/lib/dating';

const CHANNEL = { id: 'dating', name: '相亲区' } as const;

// 大厅列表：展示中的资料，联系方式一律不下发
export async function GET() {
  const guard = await datingUser();
  if (datingRejected(guard)) {
    // 游客 / 下班时间：只回规则，一份资料都不下发（前端据此显示注册提示）
    return NextResponse.json({
      guest: true,
      reason: guard.reason,
      error: guard.error,
      maxPhotos: DATING.maxPhotos,
      educations: DATING_EDUCATIONS,
      maritalStatuses: DATING_MARITAL,
    });
  }
  const list = await datingList(guard.user.id);
  return NextResponse.json({
    list,
    maxPhotos: DATING.maxPhotos,
    educations: DATING_EDUCATIONS,
    maritalStatuses: DATING_MARITAL,
  });
}

// 发布资料：必填项齐全才落库，选填项留空即存空（展示为「保密」）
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
    return rejectPublicContent(req, user, input.intro, intro, CHANNEL, '发布');
  }
  const criteria = inspectDatingText(input.criteria, customWords, {
    min: DATING.criteriaMin,
    max: DATING.criteriaMax,
  });
  if (datingTextRejected(criteria)) {
    return rejectPublicContent(req, user, input.criteria, criteria, CHANNEL, '发布');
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

  void trackEvent({ name: 'dating_create', userId: user.id, guest: false });

  return NextResponse.json({ ok: true, id: profile.id });
}
