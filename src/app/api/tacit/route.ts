import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { prisma } from '@/lib/prisma';
import {
  buildTacitResult,
  isTacitCategory,
  parseTacitAnswers,
  parseTacitQuestions,
  pickTacitQuestions,
} from '@/lib/tacit';
import { tacitRejected, tacitUser } from '@/lib/tacit-guard';
import { getTacitConfig } from '@/lib/tacit-config';
import { isFeatureEnabled } from '@/lib/features';

/** 分享链接里的 token：12 位 URL 安全随机串，足够短也猜不到 */
function createToken(): string {
  return randomBytes(9).toString('base64url');
}

// 我的测验列表：出卷与参卷都算，按时间倒序
export async function GET() {
  if (!(await isFeatureEnabled('tacit'))) {
    return NextResponse.json({ error: '默契测验暂时关闭了', reason: 'disabled' }, { status: 403 });
  }
  const guard = await tacitUser();
  if (tacitRejected(guard)) {
    return NextResponse.json(
      { guest: guard.reason === 'guest', error: guard.error, reason: guard.reason },
      { status: guard.status },
    );
  }

  const me = guard.user.id;
  const quizzes = await prisma.tacitQuiz.findMany({
    where: { OR: [{ creatorId: me }, { partnerId: me }] },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });

  const items = quizzes.map((quiz) => {
    const questions = parseTacitQuestions(quiz.questions);
    const isCreator = quiz.creatorId === me;
    const done = !!quiz.completedAt;
    let state: 'todo' | 'waiting' | 'done' = 'waiting';
    if (done) state = 'done';
    else if (isCreator) state = quiz.creatorDoneAt ? 'waiting' : 'todo';

    const score = done
      ? buildTacitResult(
          questions,
          parseTacitAnswers(quiz.creatorAnswers, questions.length),
          parseTacitAnswers(quiz.partnerAnswers, questions.length),
        )
      : null;

    return {
      token: quiz.token,
      category: quiz.category,
      createdAt: quiz.createdAt,
      completedAt: quiz.completedAt,
      creatorName: quiz.creatorName,
      partnerName: quiz.partnerName,
      role: isCreator ? 'creator' : 'partner',
      state,
      score: score?.score ?? null,
      total: score?.total ?? questions.length,
      percent: score?.percent ?? null,
    };
  });

  const config = await getTacitConfig();
  return NextResponse.json({
    guest: false,
    items,
    categories: config.enabled,
    questionCount: config.questions,
  });
}

// 创建一份测验：按分类抽题并快照，返回给前端立即进入答题
export async function POST(req: NextRequest) {
  if (!(await isFeatureEnabled('tacit'))) {
    return NextResponse.json({ error: '默契测验暂时关闭了' }, { status: 403 });
  }
  const guard = await tacitUser();
  if (tacitRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const body = await req.json().catch(() => null);
  const category = body?.category;
  if (!isTacitCategory(category)) {
    return NextResponse.json({ error: '请选择测验分类' }, { status: 400 });
  }

  const config = await getTacitConfig();
  if (!config.enabled.includes(category)) {
    return NextResponse.json({ error: '这一类暂未开放，换一个试试' }, { status: 400 });
  }

  const questions = pickTacitQuestions(category, config.questions);
  const quiz = await prisma.tacitQuiz.create({
    data: {
      token: createToken(),
      category,
      creatorId: guard.user.id,
      creatorName: guard.user.name,
      questions: JSON.stringify(questions),
    },
    select: { token: true, category: true, creatorName: true, createdAt: true },
  });

  return NextResponse.json({ ok: true, quiz: { ...quiz, questions } });
}
