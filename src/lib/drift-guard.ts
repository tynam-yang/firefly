// 漂流瓶的违规处置：复用公开互动功能共用的那套判定，只固定自己的归档标识。

import { NextRequest, NextResponse } from 'next/server';
import type { AuthUser } from './auth';
import type { DriftInspect } from './drift';
import { rejectPublicContent } from './public-guard';

const CHANNEL = { id: 'drift-bottle', name: '漂流瓶' } as const;

/**
 * 内容被拒时生成响应；命中封禁规则时顺带执行封禁。
 * 调用方只在 `inspected.ok === false` 时调用。
 */
export async function rejectDriftContent(
  req: NextRequest,
  user: AuthUser,
  raw: string,
  inspected: Extract<DriftInspect, { ok: false }>,
  scene: '投放' | '回复',
): Promise<NextResponse> {
  return rejectPublicContent(req, user, raw, inspected, CHANNEL, scene);
}
