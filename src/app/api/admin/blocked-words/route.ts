import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';
import { invalidateBlockedWordsCache } from '@/lib/blocked-words';
import { SYSTEM_BLOCKED_WORDS } from '@/lib/moderation';

const MAX_WORD_LENGTH = 30;
const SYSTEM_WORD_SET = new Set(SYSTEM_BLOCKED_WORDS.map((w) => w.toLowerCase()));

// 自定义屏蔽词列表 + 系统内置屏蔽词
export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const words = await prisma.blockedWord.findMany({
    orderBy: { createdAt: 'desc' },
  });
  return NextResponse.json({ words, systemWords: SYSTEM_BLOCKED_WORDS });
}

// 新增屏蔽词
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const word = typeof body.word === 'string' ? body.word.trim() : '';

  if (!word) {
    return NextResponse.json({ error: '请输入屏蔽词' }, { status: 400 });
  }
  if (word.length > MAX_WORD_LENGTH) {
    return NextResponse.json(
      { error: `屏蔽词不能超过 ${MAX_WORD_LENGTH} 个字符` },
      { status: 400 },
    );
  }
  if (SYSTEM_WORD_SET.has(word.toLowerCase())) {
    return NextResponse.json(
      { error: '该词已在系统屏蔽词中，无需重复添加' },
      { status: 409 },
    );
  }

  const existing = await prisma.blockedWord.findUnique({ where: { word } });
  if (existing) {
    return NextResponse.json({ error: '该屏蔽词已存在' }, { status: 409 });
  }

  const created = await prisma.blockedWord.create({ data: { word } });
  invalidateBlockedWordsCache();
  return NextResponse.json({ word: created });
}

// 修改自定义屏蔽词
export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const id = typeof body.id === 'string' ? body.id : '';
  const word = typeof body.word === 'string' ? body.word.trim() : '';

  if (!id) {
    return NextResponse.json({ error: '缺少屏蔽词 ID' }, { status: 400 });
  }
  if (!word) {
    return NextResponse.json({ error: '请输入屏蔽词' }, { status: 400 });
  }
  if (word.length > MAX_WORD_LENGTH) {
    return NextResponse.json(
      { error: `屏蔽词不能超过 ${MAX_WORD_LENGTH} 个字符` },
      { status: 400 },
    );
  }
  if (SYSTEM_WORD_SET.has(word.toLowerCase())) {
    return NextResponse.json(
      { error: '该词已在系统屏蔽词中，不能作为自定义词' },
      { status: 409 },
    );
  }

  const existing = await prisma.blockedWord.findUnique({ where: { word } });
  if (existing && existing.id !== id) {
    return NextResponse.json({ error: '该屏蔽词已存在' }, { status: 409 });
  }

  const updated = await prisma.blockedWord
    .update({ where: { id }, data: { word } })
    .catch(() => null);
  if (!updated) {
    return NextResponse.json({ error: '屏蔽词不存在' }, { status: 404 });
  }

  invalidateBlockedWordsCache();
  return NextResponse.json({ word: updated });
}

// 删除屏蔽词
export async function DELETE(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const id = req.nextUrl.searchParams.get('id') ?? '';
  if (!id) {
    return NextResponse.json({ error: '缺少屏蔽词 ID' }, { status: 400 });
  }

  await prisma.blockedWord.delete({ where: { id } }).catch(() => null);
  invalidateBlockedWordsCache();
  return NextResponse.json({ ok: true });
}
