import { readFile } from 'fs/promises';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { isAdmin } from '@/lib/admin';

// 被自动拦截的违规图片：只给已登录的管理员复核，绝不走公开静态通道。
// 存盘目录与普通上传一致（uploads/blocked/<年月>/…），这里按段读盘并做穿越防护。
const UPLOAD_DIR = path.join(process.cwd(), 'uploads');
const BLOCKED_PREFIX = 'blocked';

const CONTENT_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  if (!(await isAdmin())) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const { path: segments } = await params;
  const name = segments.join('/');

  // 只允许取 blocked/ 下的文件，防止借这个接口读其它目录
  if (
    !name ||
    !name.startsWith(`${BLOCKED_PREFIX}/`) ||
    name.includes('..') ||
    name.includes('\\') ||
    path.isAbsolute(name)
  ) {
    return new NextResponse('Not Found', { status: 404 });
  }

  const base = path.join(UPLOAD_DIR, BLOCKED_PREFIX);
  const filePath = path.join(UPLOAD_DIR, ...name.split('/'));
  if (!filePath.startsWith(base + path.sep)) {
    return new NextResponse('Not Found', { status: 404 });
  }

  let data: Buffer;
  try {
    data = await readFile(filePath);
  } catch {
    return new NextResponse('Not Found', { status: 404 });
  }

  const type = CONTENT_TYPES[path.extname(name).toLowerCase()] ?? 'application/octet-stream';
  return new NextResponse(new Uint8Array(data), {
    headers: {
      'Content-Type': type,
      'Content-Length': String(data.byteLength),
      // 证据图不缓存到 CDN / 代理，避免残留
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
