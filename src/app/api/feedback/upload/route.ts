import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { uploadAbsDir, uploadRelDir, uploadUrl } from '@/lib/upload-paths';

const IMAGE_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

const MAX_SIZE = 5 * 1024 * 1024; // 5MB

// 反馈/举报图片上传：不受上班时间限制
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user.id) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }
  if (user.banned) {
    return NextResponse.json({ error: '账号已被封禁' }, { status: 403 });
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: '请选择图片文件' }, { status: 400 });
  }

  const ext = IMAGE_TYPES[file.type];
  if (!ext) {
    return NextResponse.json({ error: '仅支持 PNG / JPG / GIF / WEBP 图片' }, { status: 400 });
  }
  if (file.size > MAX_SIZE) {
    return NextResponse.json({ error: '图片不能超过 5MB' }, { status: 400 });
  }

  // 反馈截图按年月单独归档，避免与主目录混放
  const relDir = uploadRelDir('feedback');
  const dir = uploadAbsDir(relDir);
  await mkdir(dir, { recursive: true });

  const name = `fb-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  await writeFile(path.join(dir, name), Buffer.from(await file.arrayBuffer()));

  return NextResponse.json({ url: uploadUrl(relDir, name) });
}
