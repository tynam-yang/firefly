#!/usr/bin/env node
// 生产库迁移脚本：用户 ID 由字符串（cuid）改为数字自增，并把 1 号固定为最高管理员杨定佳
//
// 旧库：User.id 为 TEXT（cuid），各表外键 userId / senderId 等也是 TEXT
// 新库：User.id 为 INTEGER 自增，外键随之改为 INTEGER
//
// 做法：先把旧库完整读入内存 → 生成 旧ID → 新数字ID 的映射 → 备份旧库 →
//       用新 schema 重建空库 → 按映射写入全部数据 → 校验行数
//
// 用法（在生产服务器项目根目录执行）：
//   node scripts/migrate-user-id.mjs --dry-run   # 只看计划，不改库
//   node scripts/migrate-user-id.mjs --yes       # 真正执行
//
// 注意：脚本会替换数据库文件，执行前请先停服：
//   npm run stop

import { PrismaClient } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SUPER_ADMIN_PHONE = '13669195445';
const SUPER_ADMIN_REAL_NAME = '杨定佳';
const SUPER_ADMIN_NAME = '拾荒人';

const argv = new Set(process.argv.slice(2));
const dryRun = argv.has('--dry-run');
if (!dryRun && !argv.has('--yes')) {
  console.error('为避免误操作，请加参数：node scripts/migrate-user-id.mjs --yes（或 --dry-run 先看计划）');
  process.exit(1);
}

// —— 定位数据库文件 ——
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
const relativePath = dbUrl.replace(/^file:/, '');
const dbPath = path.isAbsolute(relativePath)
  ? relativePath
  : path.join(ROOT, 'prisma', relativePath);

if (!fs.existsSync(dbPath)) {
  console.error(`找不到数据库文件：${dbPath}`);
  process.exit(1);
}

const toDate = (value) => {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return value;
  if (typeof value === 'bigint') return new Date(Number(value));
  if (typeof value === 'number') return new Date(value);
  const text = String(value).trim();
  if (/^\d+$/.test(text)) return new Date(Number(text));
  // SQLite 的 CURRENT_TIMESTAMP 是 UTC 时间，补 Z 避免被当成本地时间
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)) {
    return new Date(`${text.replace(' ', 'T')}Z`);
  }
  return new Date(text);
};

const toInt = (value) => (value === null || value === undefined ? null : Number(value));
const toBool = (value) => Boolean(Number(value));

// 各表必填的日期字段：旧库缺失时补当前时间，避免写入失败
const REQUIRED_DATES = {
  User: ['createdAt', 'updatedAt'],
  Conversation: ['createdAt', 'updatedAt'],
  GroupMember: ['joinedAt'],
  GroupInvite: ['createdAt'],
  ModerationAlert: ['createdAt'],
  Message: ['createdAt', 'updatedAt'],
  PrivateMessage: ['createdAt'],
  LoginLog: ['createdAt'],
  IpBan: ['createdAt', 'expiresAt'],
  Feedback: ['createdAt'],
  SystemConfig: ['updatedAt'],
  BlockedWord: ['createdAt'],
};

// 字段值转换：缺列、空值都按类型给安全默认值
function convertValue(tableName, field, kind, raw) {
  if (kind === 'bool') return raw === undefined || raw === null ? false : toBool(raw);
  if (kind === 'date') {
    const date = raw === undefined || raw === null ? null : toDate(raw);
    if (date) return date;
    return REQUIRED_DATES[tableName]?.includes(field) ? new Date() : null;
  }
  if (kind === 'int') return raw === undefined || raw === null ? null : toInt(raw);
  if (raw === undefined || raw === null) {
    if (field === 'role') return 'employee';
    if (field === 'method') return 'password';
    return null;
  }
  return raw;
}

// 字段类型：text / int / bool / date / ref（外键，必须能映射到用户）
const TABLES = [
  {
    name: 'User',
    kinds: {
      email: 'text', phone: 'text', realName: 'text', name: 'text', avatar: 'text',
      role: 'text', isGuest: 'bool', isBot: 'bool', isSuperAdmin: 'bool',
      banned: 'bool', bannedUntil: 'date', guestToken: 'text', passwordHash: 'text',
      createdAt: 'date', updatedAt: 'date',
    },
  },
  {
    name: 'Conversation',
    kinds: {
      type: 'text', name: 'text', description: 'text', icon: 'text',
      isPublic: 'bool', requireApprove: 'bool', ownerId: 'ref?', privatePair: 'text',
      banned: 'bool', bannedAt: 'date', announcement: 'text', announcementAt: 'date',
      announcementBy: 'text', createdAt: 'date', updatedAt: 'date', deletedAt: 'date',
    },
  },
  {
    name: 'GroupMember',
    kinds: {
      conversationId: 'text', userId: 'ref', role: 'text', joinedAt: 'date',
      lastReadAt: 'date', pinnedAt: 'date', hiddenAt: 'date',
    },
  },
  {
    name: 'GroupInvite',
    kinds: {
      conversationId: 'text', inviterId: 'ref', joinerId: 'ref', status: 'text',
      message: 'text', createdAt: 'date', processedAt: 'date',
    },
  },
  {
    name: 'ModerationAlert',
    kinds: {
      conversationId: 'text', conversationName: 'text', senderId: 'ref',
      senderName: 'text', content: 'text', severity: 'text', createdAt: 'date',
      handledAt: 'date',
    },
  },
  {
    name: 'Message',
    kinds: {
      conversationId: 'text', senderId: 'ref', content: 'text', imageUrl: 'text',
      replyToId: 'text', createdAt: 'date', updatedAt: 'date',
    },
  },
  {
    name: 'PrivateMessage',
    kinds: {
      senderId: 'ref', receiverId: 'ref', conversationId: 'text', content: 'text',
      imageUrl: 'text', replyToId: 'text', isRead: 'bool', createdAt: 'date',
    },
  },
  {
    name: 'LoginLog',
    kinds: {
      userId: 'ref', phone: 'text', method: 'text', success: 'bool', ip: 'text',
      userAgent: 'text', browser: 'text', os: 'text', device: 'text', screen: 'text',
      language: 'text', timezone: 'text', platform: 'text', referer: 'text',
      acceptLanguage: 'text', createdAt: 'date',
    },
  },
  {
    name: 'IpBan',
    kinds: {
      ip: 'text', userId: 'ref?', reason: 'text', createdAt: 'date', expiresAt: 'date',
    },
  },
  {
    name: 'Feedback',
    kinds: {
      userId: 'ref', type: 'text', title: 'text', content: 'text', imageUrl: 'text',
      status: 'text', reply: 'text', replyAt: 'date', createdAt: 'date',
    },
  },
  {
    name: 'SystemConfig',
    kinds: { workStart: 'int', workEnd: 'int', workDays: 'text', updatedAt: 'date' },
  },
  {
    name: 'BlockedWord',
    kinds: { word: 'text', createdAt: 'date' },
  },
];

const prisma = new PrismaClient();

try {
  // 1. 确认旧库结构与数据是否已经迁移过
  const tableRows = await prisma.$queryRawUnsafe(
    "SELECT name FROM sqlite_master WHERE type='table'",
  );
  const existingTables = new Set(tableRows.map((r) => r.name));

  const userColumns = await prisma.$queryRawUnsafe('PRAGMA table_info("User")');
  const idColumn = userColumns.find((c) => c.name === 'id');
  const alreadyNumeric = idColumn && /INT/i.test(idColumn.type);
  const users = await prisma.$queryRawUnsafe(
    'SELECT * FROM "User" ORDER BY createdAt ASC, id ASC',
  );

  if (alreadyNumeric && users.every((u) => typeof u.id === 'number' || typeof u.id === 'bigint')) {
    console.log('数据库已是数字 ID，无需迁移。');
    process.exit(0);
  }

  // 2. 生成映射：最高管理员固定 1 号，其余按注册时间排序
  const superAdmin =
    users.find((u) => u.phone === SUPER_ADMIN_PHONE) ??
    users.find((u) => u.realName === SUPER_ADMIN_REAL_NAME) ??
    null;

  const ordered = superAdmin
    ? [superAdmin, ...users.filter((u) => u !== superAdmin)]
    : users;
  const idMap = new Map();
  // 最高管理员占 1 号；不存在时给新建的管理员留出 1 号
  const startAt = superAdmin ? 1 : 2;
  ordered.forEach((user, index) => idMap.set(String(user.id), index + startAt));

  const missingSuperAdmin = !superAdmin;
  console.log(
    `用户总数：${users.length}，最高管理员：${
      superAdmin ? `${superAdmin.name}(${superAdmin.phone ?? '无手机号'}) → id=1` : '不存在，将新建 id=1'
    }`,
  );

  // 3. 按映射转换各表数据
  const converted = {};
  const dropped = {};
  for (const table of TABLES) {
    if (!existingTables.has(table.name)) continue;
    const rows = await prisma.$queryRawUnsafe(
      `SELECT * FROM "${table.name}" ORDER BY rowid`,
    );

    if (table.name === 'User') {
      converted.User = rows.map((row) => {
        const data = {
          id: idMap.get(String(row.id)),
          gender: row.gender ?? 'unknown',
          points: row.points === null || row.points === undefined ? 100 : Number(row.points),
          lastCheckInAt: null,
        };
        for (const [field, kind] of Object.entries(table.kinds)) {
          data[field] = convertValue('User', field, kind, row[field]);
        }
        return data;
      });
      continue;
    }

    const list = [];
    for (const row of rows) {
      const data = { id: row.id };
      let skip = false;
      for (const [field, kind] of Object.entries(table.kinds)) {
        const raw = row[field];
        if (kind === 'ref' || kind === 'ref?') {
          if (raw === null || raw === undefined) {
            if (kind === 'ref') skip = true;
            else data[field] = null;
            continue;
          }
          const mapped = idMap.get(String(raw));
          if (mapped === undefined) {
            if (kind === 'ref') skip = true;
            else data[field] = null;
            continue;
          }
          data[field] = mapped;
          continue;
        }
        data[field] = convertValue(table.name, field, kind, raw);
      }
      if (!skip) list.push(data);
      else dropped[table.name] = (dropped[table.name] ?? 0) + 1;
    }
    converted[table.name] = list;
  }

  // 4. 备份 + 重建空库
  for (const [name, list] of Object.entries(converted)) {
    console.log(
      `  ${name}: 迁移 ${list.length} 行${dropped[name] ? `（丢弃 ${dropped[name]} 行孤儿数据）` : ''}`,
    );
  }

  if (dryRun) {
    console.log('dry-run 结束，未改动数据库。');
    process.exit(0);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = `${dbPath}.bak-int-${stamp}`;
  fs.copyFileSync(dbPath, backupPath);
  console.log(`已备份原库：${backupPath}`);

  await prisma.$disconnect();
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    const file = `${dbPath}${suffix}`;
    if (fs.existsSync(file)) fs.rmSync(file);
  }

  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  execFileSync(npx, ['prisma', 'db', 'push', '--skip-generate', '--accept-data-loss'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: dbUrl },
  });

  // 5. 写入新库
  const fresh = new PrismaClient();
  try {
    await fresh.user.createMany({ data: converted.User });

    if (missingSuperAdmin) {
      await fresh.user.create({
        data: {
          id: 1,
          name: SUPER_ADMIN_NAME,
          phone: SUPER_ADMIN_PHONE,
          realName: SUPER_ADMIN_REAL_NAME,
          role: 'employee',
          isGuest: false,
          isSuperAdmin: true,
        },
      });
      console.log('已新建 1 号最高管理员（无密码，需要用该手机号注册/设置密码后才能登录）');
    }

    for (const table of TABLES) {
      if (table.name === 'User' || !converted[table.name]?.length) continue;
      await fresh[modelKey(table.name)].createMany({ data: converted[table.name] });
    }

    // 6. 校验行数
    console.log('\n校验：');
    let ok = true;
    for (const table of TABLES) {
      const list = converted[table.name];
      if (!list) continue;
      const count = await fresh[modelKey(table.name)].count();
      const expect = list.length + (table.name === 'User' && missingSuperAdmin ? 1 : 0);
      const pass = count === expect;
      ok = ok && pass;
      console.log(`  ${table.name}: ${count}/${expect} ${pass ? '✓' : '✗'}`);
    }
    const admin = await fresh.user.findUnique({ where: { id: 1 } });
    console.log(
      `  1 号用户：${admin?.name ?? '缺失'}（${admin?.phone ?? '无手机号'}，最高管理员=${admin?.isSuperAdmin}）`,
    );
    console.log(ok ? '\n迁移完成。' : '\n行数不一致，请保留备份并人工检查。');
  } finally {
    await fresh.$disconnect();
  }

  console.log(`
下一步：
1. 启动服务：npm run start:daemon（或原来的启动命令）
2. 所有人需要重新登录（用户 ID 与登录态都已变化）
3. 确认无误后再删除备份文件：${backupPath}`);
} catch (error) {
  console.error('\n迁移失败：', error);
  console.error('原库未被删除前请勿启动服务；如需回滚，把备份文件复制回原路径即可。');
  process.exit(1);
} finally {
  await prisma.$disconnect().catch(() => {});
}

function modelKey(tableName) {
  return tableName.charAt(0).toLowerCase() + tableName.slice(1);
}
