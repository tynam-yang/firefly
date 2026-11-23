import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';
import { AGREEMENT_KINDS, ensureAgreementVersions, type AgreementKind } from '@/lib/agreements';

// 后台协议管理：两份协议的当前版本、同意人数与完整版本历史
export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  await ensureAgreementVersions();

  const rows = await prisma.agreementVersion.findMany({
    where: { kind: { in: AGREEMENT_KINDS } },
    orderBy: [{ kind: 'asc' }, { version: 'desc' }],
    select: {
      kind: true,
      version: true,
      title: true,
      content: true,
      note: true,
      createdAt: true,
    },
  });

  // 每个版本被多少人同意：同意记录按 (kind, version) 聚合
  const counts = await prisma.agreementAcceptance.groupBy({
    by: ['kind', 'version'],
    _count: { _all: true },
  });
  const countOf = (kind: string, version: number) =>
    counts.find((c) => c.kind === kind && c.version === version)?._count._all ?? 0;

  const agreements = AGREEMENT_KINDS.map((kind: AgreementKind) => {
    const versions = rows.filter((r) => r.kind === kind);
    const current = versions[0];
    return {
      kind,
      title: current?.title ?? '',
      version: current?.version ?? 1,
      updatedAt: (current?.createdAt ?? new Date()).toISOString(),
      content: current?.content ?? '',
      accepted: current ? countOf(kind, current.version) : 0,
      totalAccepted: versions.reduce((sum, v) => sum + countOf(kind, v.version), 0),
      history: versions.map((v) => ({
        version: v.version,
        title: v.title,
        content: v.content,
        note: v.note,
        createdAt: v.createdAt.toISOString(),
        accepted: countOf(kind, v.version),
      })),
    };
  });

  return NextResponse.json({ agreements });
}
