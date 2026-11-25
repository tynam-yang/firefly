import { readFile } from 'fs/promises';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';

// 上传目录放在 public 之外：public 目录只在构建时被 Next 枚举，
// 运行时新写入的文件不会进入静态清单，访问会 404。
// 这里改为路由读盘，dev / 生产构建后新增的文件都能访问。
const UPLOAD_DIR = path.join(process.cwd(), 'uploads');
// 兼容历史数据：旧图片仍在 public/uploads 下
const LEGACY_DIR = path.join(process.cwd(), 'public', 'uploads');

const CONTENT_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

async function readFrom(dir: string, name: string): Promise<Buffer | null> {
  const filePath = path.join(dir, name);
  // 防目录穿越
  if (!filePath.startsWith(dir + path.sep)) return null;
  try {
    return await readFile(filePath);
  } catch {
    return null;
  }
}

async function handler(
  _req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path: segments } = await params;
  const name = segments.join('/');

  if (!name || name.includes('..') || name.includes('\\') || path.isAbsolute(name)) {
    return new NextResponse('Not Found', { status: 404 });
  }

  // 被自动拦截的图片是违规证据，只允许后台复核查看（/api/admin/blocked-image），
  // 公开静态通道一律当作不存在，避免违规图借可猜的 URL 外泄。
  if (name.startsWith('blocked/')) {
    return new NextResponse('Not Found', { status: 404 });
  }

  const data = (await readFrom(UPLOAD_DIR, name)) ?? (await readFrom(LEGACY_DIR, name));
  if (!data) {
    return new NextResponse('Not Found', { status: 404 });
  }

  const type = CONTENT_TYPES[path.extname(name).toLowerCase()] ?? 'application/octet-stream';

  return new NextResponse(new Uint8Array(data), {
    headers: {
      'Content-Type': type,
      'Content-Length': String(data.byteLength),
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}

export const GET = handler;
export const HEAD = handler;
