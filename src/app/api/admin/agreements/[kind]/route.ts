import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';
import { isAgreementKind, publishAgreement } from '@/lib/agreements';

const MIN_LENGTH = 50;
const MAX_LENGTH = 60_000;

// 发布新版本：正文编辑后保存，或把历史版本恢复为新版本
export async function POST(req: NextRequest, ctx: { params: Promise<{ kind: string }> }) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const { kind } = await ctx.params;
  if (!isAgreementKind(kind)) {
    return NextResponse.json({ error: '协议不存在' }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: '请求参数格式错误' }, { status: 400 });
  }

  // 恢复历史版本：把旧正文原样发布成新版本，历史链路不断
  if (body.restoreVersion !== undefined) {
    const target = Number(body.restoreVersion);
    if (!Number.isInteger(target) || target < 1) {
      return NextResponse.json({ error: '版本号不合法' }, { status: 400 });
    }
    const source = await prisma.agreementVersion.findUnique({
      where: { kind_version: { kind, version: target } },
      select: { content: true },
    });
    if (!source) {
      return NextResponse.json({ error: '该版本不存在' }, { status: 404 });
    }
    const created = await publishAgreement({
      kind,
      content: source.content,
      note: `恢复自 v${target}`,
    });
    return NextResponse.json({ ok: true, version: created.version });
  }

  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (content.length < MIN_LENGTH) {
    return NextResponse.json({ error: `正文太短了，至少 ${MIN_LENGTH} 个字` }, { status: 400 });
  }
  if (content.length > MAX_LENGTH) {
    return NextResponse.json({ error: '正文超出长度上限（6 万字）' }, { status: 400 });
  }

  const note = typeof body.note === 'string' ? body.note : '';
  const created = await publishAgreement({ kind, content, note });
  return NextResponse.json({ ok: true, version: created.version });
}
