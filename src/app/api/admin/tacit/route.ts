import { NextRequest, NextResponse } from 'next/server';
import { isAdmin } from '@/lib/admin';
import { prisma } from '@/lib/prisma';
import { getTacitConfig, updateTacitConfig } from '@/lib/tacit-config';
import { getFeatureFlags } from '@/lib/features';

// 后台「默契测验」设置页：配置 + 一点体量数据，够看清这个功能现在被用了多少
export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未授权' }, { status: 401 });
  }

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [config, flags, total, completed, todayCreated, todayCompleted] = await Promise.all([
    getTacitConfig(),
    getFeatureFlags(),
    prisma.tacitQuiz.count(),
    prisma.tacitQuiz.count({ where: { completedAt: { not: null } } }),
    prisma.tacitQuiz.count({ where: { createdAt: { gte: startOfDay } } }),
    prisma.tacitQuiz.count({ where: { completedAt: { gte: startOfDay } } }),
  ]);

  return NextResponse.json({
    enabled: flags.tacit,
    config,
    stats: { total, completed, todayCreated, todayCompleted },
  });
}

export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未授权' }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    questions?: unknown;
    categories?: Record<string, unknown>;
  };

  const config = await updateTacitConfig({
    questions: body.questions,
    categories: body.categories as Record<string, unknown> | undefined,
  });
  return NextResponse.json({ config });
}
