#!/usr/bin/env node
// 从旧库备份中恢复「切数字 ID 时丢失」的群聊数据
//
// 背景：把 User.id 从字符串 cuid 改成数字自增时，旧库中 userId / senderId 为字符串的
//       关联行会被新库丢弃。本脚本读取旧库备份，按用户映射把消息、群成员、登录日志等
//       补回当前库（只新增，不删除现有数据）。
//
// 用法：
//   node scripts/restore-from-backup.mjs --backup prisma/dev.db.bak-20261117 --dry-run
//   node scripts/restore-from-backup.mjs --backup prisma/dev.db.bak-20261117 --yes
//
// 恢复内容：Message / GroupMember / PrivateMessage / LoginLog / ModerationAlert /
//           IpBan / Feedback / GroupInvite，以及 Conversation.ownerId
// 旧库中缺失的用户会自动按原 ID 顺序补建，保证消息发送者不丢。

import { PrismaClient } from '@prisma/client';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const getArg = (name) => {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
};
const backupArg = getArg('--backup');
const dryRun = argv.includes('--dry-run');
if (!backupArg || (!dryRun && !argv.includes('--yes'))) {
  console.error(
    '用法：node scripts/restore-from-backup.mjs --backup prisma/dev.db.bak-20261117 [--dry-run | --yes]',
  );
  process.exit(1);
}

const backupPath = path.isAbsolute(backupArg) ? backupArg : path.join(ROOT, backupArg);
if (!fs.existsSync(backupPath)) {
  console.error(`找不到备份数据库：${backupPath}`);
  process.exit(1);
}

// 当前库沿用 .env 里的 DATABASE_URL；备份库单独指定
function readEnvDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envFile = path.join(ROOT, '.env');
  if (fs.existsSync(envFile)) {
    const line = fs
      .readFileSync(envFile, 'utf8')
      .split('\n')
      .find((l) => l.trim().startsWith('DATABASE_URL'));
    if (line) return line.split('=')[1]?.trim().replace(/^["']|["']$/g, '');
  }
  return 'file:./dev.db';
}

const dbUrl = readEnvDatabaseUrl();
process.env.DATABASE_URL = dbUrl;

const toDate = (value) => {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return value;
  if (typeof value === 'bigint') return new Date(Number(value));
  if (typeof value === 'number') return new Date(value);
  const text = String(value).trim();
  if (/^\d+$/.test(text)) return new Date(Number(text));
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)) {
    return new Date(`${text.replace(' ', 'T')}Z`);
  }
  return new Date(text);
};
const toBool = (value) => Boolean(Number(value));

const prisma = new PrismaClient();
const backup = new PrismaClient({ datasources: { db: { url: `file:${backupPath}` } } });

const stats = {};
const skipped = {};

try {
  const tables = new Set(
    (await backup.$queryRawUnsafe("SELECT name FROM sqlite_master WHERE type='table'")).map(
      (r) => r.name,
    ),
  );

  const readBackup = async (table) =>
    tables.has(table)
      ? backup.$queryRawUnsafe(`SELECT * FROM "${table}" ORDER BY rowid`)
      : [];

  const existingIds = async (table) =>
    new Set(
      (await prisma.$queryRawUnsafe(`SELECT id FROM "${table}"`)).map((r) => String(r.id)),
    );

  // 1. 旧用户 → 新数字 ID
  const oldUsers = await readBackup('User');
  const currentUsers = await prisma.user.findMany();
  const bot = currentUsers.find((u) => u.isBot);
  const userIdMap = new Map();
  const missingUsers = [];
  let nextId = Math.max(0, ...currentUsers.map((u) => u.id)) + 1;

  for (const old of oldUsers) {
    const oldId = String(old.id);
    let matched =
      oldId === 'firefly-bot'
        ? bot
        : (old.phone && currentUsers.find((u) => u.phone === old.phone)) ||
          currentUsers.find(
            (u) => u.name === old.name && u.createdAt.getTime() === Number(old.createdAt),
          ) ||
          undefined;

    if (!matched) {
      const sameName = currentUsers.filter((u) => u.name === old.name);
      if (sameName.length === 1) matched = sameName[0];
    }

    if (matched) {
      userIdMap.set(oldId, matched.id);
      continue;
    }

    // 当前库没有这个用户：补建，保留昵称/时间，避免消息发送者丢失
    const id = nextId++;
    userIdMap.set(oldId, id);
    missingUsers.push({
      id,
      email: old.email ?? null,
      phone: old.phone ?? null,
      realName: old.realName ?? null,
      name: old.name,
      avatar: old.avatar ?? null,
      role: old.role ?? 'employee',
      isGuest: toBool(old.isGuest),
      isBot: toBool(old.isBot),
      isSuperAdmin: toBool(old.isSuperAdmin),
      banned: toBool(old.banned),
      bannedUntil: toDate(old.bannedUntil),
      gender: old.gender ?? 'unknown',
      points: old.points == null ? 100 : Number(old.points),
      guestToken: old.guestToken ?? null,
      passwordHash: old.passwordHash ?? null,
      createdAt: toDate(old.createdAt) ?? new Date(),
      updatedAt: toDate(old.updatedAt) ?? new Date(),
    });
  }

  const mapUser = (value) => userIdMap.get(String(value));
  const conversationIds = new Set(
    (await prisma.conversation.findMany({ select: { id: true } })).map((c) => c.id),
  );

  if (!dryRun && missingUsers.length > 0) {
    await prisma.user.createMany({ data: missingUsers });
  }

  // 2. 群成员
  {
    const rows = [];
    const pairs = new Set(
      (await prisma.groupMember.findMany({ select: { conversationId: true, userId: true } })).map(
        (m) => `${m.conversationId}:${m.userId}`,
      ),
    );
    for (const old of await readBackup('GroupMember')) {
      const userId = mapUser(old.userId);
      if (!conversationIds.has(old.conversationId) || userId === undefined) {
        skipped.GroupMember = (skipped.GroupMember ?? 0) + 1;
        continue;
      }
      if (pairs.has(`${old.conversationId}:${userId}`)) continue;
      pairs.add(`${old.conversationId}:${userId}`);
      rows.push({
        id: String(old.id),
        conversationId: old.conversationId,
        userId,
        role: old.role ?? 'member',
        joinedAt: toDate(old.joinedAt) ?? new Date(),
        lastReadAt: toDate(old.lastReadAt),
        pinnedAt: toDate(old.pinnedAt),
        hiddenAt: toDate(old.hiddenAt),
      });
    }
    stats.GroupMember = rows.length;
    if (!dryRun && rows.length) await prisma.groupMember.createMany({ data: rows });
  }

  // 3. 群聊消息
  {
    const rows = [];
    const existing = await existingIds('Message');
    for (const old of await readBackup('Message')) {
      const senderId = mapUser(old.senderId);
      if (
        !conversationIds.has(old.conversationId) ||
        senderId === undefined ||
        existing.has(String(old.id))
      ) {
        skipped.Message = (skipped.Message ?? 0) + 1;
        continue;
      }
      rows.push({
        id: String(old.id),
        conversationId: old.conversationId,
        senderId,
        content: old.content,
        imageUrl: old.imageUrl ?? null,
        replyToId: old.replyToId ?? null,
        createdAt: toDate(old.createdAt) ?? new Date(),
        updatedAt: toDate(old.updatedAt) ?? new Date(),
      });
    }
    stats.Message = rows.length;
    if (!dryRun && rows.length) {
      // 按时间顺序分批写入，保证 replyToId 指向的消息已存在
      for (const row of rows) {
        await prisma.message.create({ data: row });
      }
    }
  }

  // 4. 私聊消息
  {
    const rows = [];
    const existing = await existingIds('PrivateMessage');
    for (const old of await readBackup('PrivateMessage')) {
      const senderId = mapUser(old.senderId);
      const receiverId = mapUser(old.receiverId);
      if (senderId === undefined || receiverId === undefined || existing.has(String(old.id))) {
        skipped.PrivateMessage = (skipped.PrivateMessage ?? 0) + 1;
        continue;
      }
      rows.push({
        id: String(old.id),
        senderId,
        receiverId,
        conversationId: old.conversationId ?? null,
        content: old.content,
        imageUrl: old.imageUrl ?? null,
        replyToId: old.replyToId ?? null,
        isRead: toBool(old.isRead),
        createdAt: toDate(old.createdAt) ?? new Date(),
      });
    }
    stats.PrivateMessage = rows.length;
    if (!dryRun && rows.length) await prisma.privateMessage.createMany({ data: rows });
  }

  // 5. 登录日志
  {
    const rows = [];
    const existing = await existingIds('LoginLog');
    for (const old of await readBackup('LoginLog')) {
      const userId = mapUser(old.userId);
      if (userId === undefined || existing.has(String(old.id))) {
        skipped.LoginLog = (skipped.LoginLog ?? 0) + 1;
        continue;
      }
      rows.push({
        id: String(old.id),
        userId,
        phone: old.phone ?? null,
        method: old.method ?? 'password',
        success: toBool(old.success),
        ip: old.ip ?? null,
        city: null,
        userAgent: old.userAgent ?? null,
        browser: old.browser ?? null,
        os: old.os ?? null,
        device: old.device ?? null,
        screen: old.screen ?? null,
        language: old.language ?? null,
        timezone: old.timezone ?? null,
        platform: old.platform ?? null,
        referer: old.referer ?? null,
        acceptLanguage: old.acceptLanguage ?? null,
        createdAt: toDate(old.createdAt) ?? new Date(),
      });
    }
    stats.LoginLog = rows.length;
    if (!dryRun && rows.length) await prisma.loginLog.createMany({ data: rows });
  }

  // 6. 违规预警
  {
    const rows = [];
    const existing = await existingIds('ModerationAlert');
    for (const old of await readBackup('ModerationAlert')) {
      const senderId = mapUser(old.senderId);
      if (
        senderId === undefined ||
        !conversationIds.has(old.conversationId) ||
        existing.has(String(old.id))
      ) {
        skipped.ModerationAlert = (skipped.ModerationAlert ?? 0) + 1;
        continue;
      }
      rows.push({
        id: String(old.id),
        conversationId: old.conversationId,
        conversationName: old.conversationName ?? null,
        senderId,
        senderName: old.senderName,
        content: old.content,
        severity: old.severity,
        createdAt: toDate(old.createdAt) ?? new Date(),
        handledAt: toDate(old.handledAt),
      });
    }
    stats.ModerationAlert = rows.length;
    if (!dryRun && rows.length) await prisma.moderationAlert.createMany({ data: rows });
  }

  // 7. IP 封禁
  {
    const rows = [];
    const existing = await existingIds('IpBan');
    const ips = new Set((await prisma.ipBan.findMany({ select: { ip: true } })).map((i) => i.ip));
    for (const old of await readBackup('IpBan')) {
      if (existing.has(String(old.id)) || ips.has(old.ip)) continue;
      ips.add(old.ip);
      rows.push({
        id: String(old.id),
        ip: old.ip,
        userId: old.userId == null ? null : (mapUser(old.userId) ?? null),
        reason: old.reason ?? null,
        createdAt: toDate(old.createdAt) ?? new Date(),
        expiresAt: toDate(old.expiresAt) ?? new Date(),
      });
    }
    stats.IpBan = rows.length;
    if (!dryRun && rows.length) await prisma.ipBan.createMany({ data: rows });
  }

  // 8. 反馈举报
  {
    const rows = [];
    const existing = await existingIds('Feedback');
    for (const old of await readBackup('Feedback')) {
      const userId = mapUser(old.userId);
      if (userId === undefined || existing.has(String(old.id))) {
        skipped.Feedback = (skipped.Feedback ?? 0) + 1;
        continue;
      }
      rows.push({
        id: String(old.id),
        userId,
        type: old.type,
        title: old.title,
        content: old.content,
        imageUrl: old.imageUrl ?? null,
        status: old.status ?? 'pending',
        reply: old.reply ?? null,
        replyAt: toDate(old.replyAt),
        createdAt: toDate(old.createdAt) ?? new Date(),
      });
    }
    stats.Feedback = rows.length;
    if (!dryRun && rows.length) await prisma.feedback.createMany({ data: rows });
  }

  // 9. 群邀请
  {
    const rows = [];
    const existing = await existingIds('GroupInvite');
    for (const old of await readBackup('GroupInvite')) {
      const inviterId = mapUser(old.inviterId);
      const joinerId = mapUser(old.joinerId);
      if (
        inviterId === undefined ||
        joinerId === undefined ||
        !conversationIds.has(old.conversationId) ||
        existing.has(String(old.id))
      ) {
        skipped.GroupInvite = (skipped.GroupInvite ?? 0) + 1;
        continue;
      }
      rows.push({
        id: String(old.id),
        conversationId: old.conversationId,
        inviterId,
        joinerId,
        status: old.status ?? 'pending',
        message: old.message ?? null,
        createdAt: toDate(old.createdAt) ?? new Date(),
        processedAt: toDate(old.processedAt),
      });
    }
    stats.GroupInvite = rows.length;
    if (!dryRun && rows.length) await prisma.groupInvite.createMany({ data: rows });
  }

  // 10. 群主归属：当前为空才补
  let ownerFixed = 0;
  if (!dryRun) {
    for (const old of await readBackup('Conversation')) {
      const ownerId = old.ownerId == null ? undefined : mapUser(old.ownerId);
      if (ownerId === undefined) continue;
      const current = await prisma.conversation.findUnique({
        where: { id: old.id },
        select: { ownerId: true },
      });
      if (current && current.ownerId == null) {
        await prisma.conversation.update({ where: { id: old.id }, data: { ownerId } });
        ownerFixed += 1;
      }
    }
  }

  // 输出结果
  console.log(`备份库：${backupPath}`);
  console.log(`用户映射：${userIdMap.size} 个，需补建用户 ${missingUsers.length} 个`);
  for (const [table, count] of Object.entries(stats)) {
    console.log(`  ${table}: ${dryRun ? '将恢复' : '已恢复'} ${count} 行${skipped[table] ? `（跳过 ${skipped[table]} 行）` : ''}`);
  }
  if (!dryRun) console.log(`  Conversation.ownerId: 补全 ${ownerFixed} 个`);

  if (dryRun) {
    console.log('dry-run 结束，未写入任何数据。');
  } else {
    const totalMessages = await prisma.message.count();
    const publicMessages = await prisma.message.count({
      where: { conversationId: 'public-firefly' },
    });
    console.log(`\n当前消息总数：${totalMessages}，萤火虫大群：${publicMessages}`);
    console.log('恢复完成，刷新页面即可看到历史消息。');
  }
} catch (error) {
  console.error('恢复失败：', error);
  process.exit(1);
} finally {
  await prisma.$disconnect().catch(() => {});
  await backup.$disconnect().catch(() => {});
}
