import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  buildTacitResult,
  parseTacitAnswers,
  parseTacitQuestions,
  tacitVerdict,
} from '@/lib/tacit';
import { tacitViewer, tacitViewerRejected } from '@/lib/tacit-guard';

type QuizRow = {
  token: string;
  category: string;
  creatorId: number;
  creatorName: string;
  questions: string;
  creatorAnswers: string | null;
  creatorDoneAt: Date | null;
  partnerId: number | null;
  partnerName: string | null;
  partnerAnswers: string | null;
  partnerDoneAt: Date | null;
  createdAt: Date;
  completedAt: Date | null;
};

/** 按查看者拼装返回体：没交卷的人看不到对方的答案，避免照着改 */
function buildPayload(quiz: QuizRow, viewerId: number) {
  const questions = parseTacitQuestions(quiz.questions);
  const total = questions.length;
  const isCreator = quiz.creatorId === viewerId;
  const isPartner = quiz.partnerId === viewerId;
  const role: 'creator' | 'partner' | 'new' = isCreator ? 'creator' : isPartner ? 'partner' : 'new';

  const creatorAnswers = parseTacitAnswers(quiz.creatorAnswers, total);
  const partnerAnswers = parseTacitAnswers(quiz.partnerAnswers, total);
  const myAnswers = role === 'creator' ? creatorAnswers : role === 'partner' ? partnerAnswers : [];

  const completed = !!quiz.completedAt;
  const result = completed
    ? (() => {
        const base = buildTacitResult(questions, creatorAnswers, partnerAnswers);
        return {
          ...base,
          creatorName: quiz.creatorName,
          partnerName: quiz.partnerName ?? '对方',
          category: quiz.category,
          verdict: tacitVerdict(quiz.category, base.percent),
        };
      })()
    : null;

  return {
    token: quiz.token,
    category: quiz.category,
    createdAt: quiz.createdAt,
    completedAt: quiz.completedAt,
    creatorName: quiz.creatorName,
    partnerName: quiz.partnerName,
    role,
    questions,
    myAnswers,
    creatorDone: !!quiz.creatorDoneAt,
    partnerDone: !!quiz.partnerDoneAt,
    completed,
    result,
  };
}

// 打开分享链接：只返回当前查看者有权看的部分
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  // 受邀者可能是游客：这里只挡封禁，登录与否都能看链接内容
  const guard = await tacitViewer();
  if (tacitViewerRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const { token } = await params;
  const quiz = await prisma.tacitQuiz.findUnique({ where: { token } });
  if (!quiz) {
    return NextResponse.json({ error: '这份测验不存在，或者链接已经失效' }, { status: 404 });
  }

  const me = guard.user.id;
  const isCreator = quiz.creatorId === me;
  const isPartner = quiz.partnerId === me;

  // 路过的第三人：只能参加「出卷人已交卷、还没有人接卷」的测验
  if (!isCreator && !isPartner) {
    if (quiz.completedAt) {
      return NextResponse.json({ error: '这份测验已经完成了' }, { status: 403 });
    }
    if (quiz.partnerId) {
      return NextResponse.json({ error: '这份测验已经有人参加了' }, { status: 403 });
    }
    if (!quiz.creatorDoneAt) {
      return NextResponse.json({ error: '出卷人还没作答，先等等再来' }, { status: 409 });
    }
  }

  return NextResponse.json({ guest: false, quiz: buildPayload(quiz, me) });
}

// 交卷：出卷人先答，对方再答；两边都答完立即结算
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const guard = await tacitViewer();
  if (tacitViewerRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const me = guard.user;

  const { token } = await params;
  const quiz = await prisma.tacitQuiz.findUnique({ where: { token } });
  if (!quiz) {
    return NextResponse.json({ error: '这份测验不存在，或者链接已经失效' }, { status: 404 });
  }

  const questions = parseTacitQuestions(quiz.questions);
  const body = await req.json().catch(() => null);
  const raw = body?.answers;
  if (!Array.isArray(raw) || raw.length !== questions.length) {
    return NextResponse.json({ error: '请把题目全部答完再提交' }, { status: 400 });
  }
  const answers: number[] = [];
  for (let i = 0; i < questions.length; i++) {
    const value = Number(raw[i]);
    if (!Number.isInteger(value) || value < 0 || value >= questions[i].options.length) {
      return NextResponse.json({ error: '答案格式不正确，请重新选择' }, { status: 400 });
    }
    answers.push(value);
  }

  // 出卷人交卷
  if (quiz.creatorId === me.id) {
    if (quiz.creatorDoneAt) {
      return NextResponse.json({ error: '你已经交过卷了' }, { status: 409 });
    }
    await prisma.tacitQuiz.update({
      where: { token },
      data: {
        creatorAnswers: JSON.stringify(answers),
        creatorDoneAt: new Date(),
        // 理论上对方不可能先答，这里兜底：两边都齐了就直接完成
        ...(quiz.partnerDoneAt ? { completedAt: new Date() } : {}),
      },
    });
  } else {
    // 对方交卷：只能接一个「出卷人已答、还没有人接」的卷
    if (quiz.completedAt) {
      return NextResponse.json({ error: '这份测验已经完成了' }, { status: 409 });
    }
    if (quiz.partnerId && quiz.partnerId !== me.id) {
      return NextResponse.json({ error: '这份测验已经有人参加了' }, { status: 403 });
    }
    if (!quiz.creatorDoneAt) {
      return NextResponse.json({ error: '出卷人还没作答，先等等再来' }, { status: 409 });
    }
    if (quiz.partnerDoneAt) {
      return NextResponse.json({ error: '你已经交过卷了' }, { status: 409 });
    }

    // 用条件更新抢占「对方席位」，避免两个人同时点进来都算成功
    const claimed = await prisma.tacitQuiz.updateMany({
      where: { token, partnerId: null, completedAt: null },
      data: {
        partnerId: me.id,
        partnerName: me.name,
        partnerAnswers: JSON.stringify(answers),
        partnerDoneAt: new Date(),
        completedAt: new Date(),
      },
    });
    if (claimed.count === 0) {
      return NextResponse.json({ error: '这份测验刚刚被别人接走了' }, { status: 409 });
    }
  }

  const updated = await prisma.tacitQuiz.findUnique({ where: { token } });
  if (!updated) {
    return NextResponse.json({ error: '这份测验不存在，或者链接已经失效' }, { status: 404 });
  }
  return NextResponse.json({ ok: true, quiz: buildPayload(updated, me.id) });
}
