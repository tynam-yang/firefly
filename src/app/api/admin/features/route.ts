import { NextRequest, NextResponse } from 'next/server';
import { isAdmin } from '@/lib/admin';
import { getFeatureFlags, updateFeatureFlags, type FeatureFlags } from '@/lib/features';

// 功能总开关：漂流瓶 / 许愿墙 / 同频
export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未授权' }, { status: 401 });
  }
  return NextResponse.json({ features: await getFeatureFlags() });
}

export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未授权' }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as Partial<Record<keyof FeatureFlags, unknown>>;
  const patch: Partial<FeatureFlags> = {};
  for (const key of ['drift', 'wish', 'dating', 'tacit'] as const) {
    if (typeof body[key] === 'boolean') patch[key] = body[key] as boolean;
  }
  if (!Object.keys(patch).length) {
    return NextResponse.json({ error: '没有需要更新的开关' }, { status: 400 });
  }

  const features = await updateFeatureFlags(patch);
  return NextResponse.json({ features });
}
