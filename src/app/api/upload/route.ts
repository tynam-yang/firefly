import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { uploadAbsDir, uploadRelDir, uploadUrl } from '@/lib/upload-paths';
import sharp from 'sharp';
import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { isWorkingHours } from '@/lib/work-hours';
import { banIp, banIpsOfUser, blockIfIpBanned, getClientIp } from '@/lib/ip-ban';
import { scanImageForNsfw } from '@/lib/image-moderation';
import { prisma } from '@/lib/prisma';

// 允许的图片类型与对应扩展名
const IMAGE_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

const MAX_SIZE = 5 * 1024 * 1024; // 5MB
// 聊天图片压缩：最长边 1600px，显著降低加载体积
const MAX_DIMENSION = 1600;

// 上传聊天图片，返回可访问的图片路径
export async function POST(req: NextRequest) {
  // 关联被封禁用户的 IP 在封禁期内不允许上传
  const ipBlocked = await blockIfIpBanned(req.headers);
  if (ipBlocked) return ipBlocked;

  const user = await getCurrentUser();
  if (user.banned) {
    return NextResponse.json({ error: '账号已被封禁' }, { status: 403 });
  }

  if (!(await isWorkingHours())) {
    return NextResponse.json({ error: '下班了，景天也打烊了 🌿' }, { status: 403 });
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: '请选择图片文件' }, { status: 400 });
  }

  // 聊天图片与头像共用上传接口：聊天/相亲图片需要额外做安全检测与压缩
  const context = form?.get('context') === 'chat' ? 'chat' : form?.get('context') === 'dating' ? 'dating' : 'avatar';
  const conversationId =
    typeof form?.get('conversationId') === 'string' ? String(form.get('conversationId')) : '';

  const ext = IMAGE_TYPES[file.type];
  if (!ext) {
    return NextResponse.json({ error: '仅支持 PNG / JPG / GIF / WEBP 图片' }, { status: 400 });
  }

  if (file.size > MAX_SIZE) {
    return NextResponse.json({ error: '图片不能超过 5MB' }, { status: 400 });
  }

  let data = Buffer.from(await file.arrayBuffer());
  let outExt = ext;

  if (context === 'chat' || context === 'dating') {
    // 色情图片：直接封禁账号与关联 IP
    const scan = await scanImageForNsfw(data);
    if (scan.flagged) {
      // 先留证再拦截：把被拦原图写进隔离目录（blocked/），后台才能复核是否误判。
      // 存盘失败不影响拦截本身，imageUrl 留空即可。
      let evidenceUrl: string | null = null;
      try {
        const relDir = uploadRelDir('blocked');
        const dir = uploadAbsDir(relDir);
        await mkdir(dir, { recursive: true });
        const name = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
        await writeFile(path.join(dir, name), data);
        evidenceUrl = uploadUrl(relDir, name);
      } catch {
        evidenceUrl = null;
      }

      await prisma.user
        .update({ where: { id: user.id }, data: { banned: true, bannedUntil: null } })
        .catch(() => {});
      await banIpsOfUser(user.id).catch(() => {});
      const ip = getClientIp(req.headers);
      if (ip) await banIp(ip, user.id, '上传色情图片').catch(() => {});
      await prisma.moderationAlert
        .create({
          data: {
            conversationId: conversationId || 'unknown',
            conversationName: '图片上传拦截',
            senderId: user.id,
            senderName: user.name,
            content: `[色情图片已拦截] 肤色占比 ${(scan.score * 100).toFixed(1)}%`,
            severity: 'extreme',
            imageUrl: evidenceUrl,
          },
        })
        .catch(() => {});
      return NextResponse.json(
        { error: '图片涉嫌色情违规，账号已被永久封禁' },
        { status: 403 },
      );
    }

    // 压缩聊天图片（GIF 保留动画，不处理）
    if (file.type !== 'image/gif') {
      try {
        data = await sharp(data)
          .rotate()
          .resize({
            width: MAX_DIMENSION,
            height: MAX_DIMENSION,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .flatten({ background: '#ffffff' })
          .jpeg({ quality: 82, mozjpeg: true })
          .toBuffer();
        outExt = 'jpg';
      } catch {
        // 压缩失败时上传原图
      }
    }
  }

  // 按用途分类存放：头像 → avatars/；聊天图片 → chat/<会话>/<年月>/
  const relDir = uploadRelDir(context, conversationId);
  const dir = uploadAbsDir(relDir);
  await mkdir(dir, { recursive: true });

  const name = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${outExt}`;
  await writeFile(path.join(dir, name), data);

  return NextResponse.json({ url: uploadUrl(relDir, name) });
}
