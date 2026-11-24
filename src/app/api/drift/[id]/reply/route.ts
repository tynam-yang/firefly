import { NextRequest, NextResponse } from 'next/server';
import { getCustomBlockedWords } from '@/lib/blocked-words';
import { trackEvent } from '@/lib/analytics';
import { rejectDriftContent } from '@/lib/drift-guard';
import { driftUser, inspectDriftText, driftRejected, driftTextRejected, appendDriftMessage } from '@/lib/drift';

// 往来回复：作者与捞取者都可以发，但只能接对方的话，不能连续发两条
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await driftUser();
  if (driftRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;
  const { id } = await params;

  const body = await req.json().catch(() => null);
  const raw = typeof body?.content === 'string' ? body.content : '';

  const customWords = await getCustomBlockedWords();
  const inspected = inspectDriftText(raw, customWords);
  if (driftTextRejected(inspected)) {
    return rejectDriftContent(req, user, raw, inspected, '回复');
  }

  const result = await appendDriftMessage({
    bottleId: id,
    userId: user.id,
    content: inspected.content,
    riskLevel: inspected.riskLevel,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  void trackEvent({ name: 'bottle_reply', userId: user.id, guest: false });

  return NextResponse.json({ ok: true, message: result.message });
}
