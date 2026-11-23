import { connection } from 'next/server';
import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAgreement, isAgreementKind } from '@/lib/agreements';

// 公开读取当前生效的协议：注册页与协议阅读页都会用，不需要登录
export async function GET(_req: NextRequest, ctx: { params: Promise<{ kind: string }> }) {
  await connection();

  const { kind } = await ctx.params;
  if (!isAgreementKind(kind)) {
    return NextResponse.json({ error: '协议不存在' }, { status: 404 });
  }

  const doc = await getCurrentAgreement(kind);
  return NextResponse.json({
    kind: doc.kind,
    title: doc.title,
    version: doc.version,
    content: doc.content,
    updatedAt: doc.updatedAt.toISOString(),
  });
}
