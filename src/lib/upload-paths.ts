import path from 'path';

// 上传图片统一按「用途 → 会话 → 时间」分目录存放，避免单目录堆积海量文件。
// 磁盘路径与对外 URL 共用同一套相对目录，读取路由 /uploads/[...path] 直接按段解析。
export type UploadContext = 'avatar' | 'chat' | 'feedback' | 'dating' | 'blocked';

// 时间分桶：按年月。聊天大群内容多时，进一步分散到月份目录。
function monthBucket(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

// conversationId 来自客户端，做白名单清洗后再作为目录名，防止目录穿越。
function safeConversationId(id: string | undefined | null): string {
  if (!id) return 'unknown';
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  return cleaned || 'unknown';
}

// 返回相对 uploads/ 的子目录，统一用 '/' 分隔（磁盘与 URL 通用）。
export function uploadRelDir(context: UploadContext, conversationId?: string): string {
  const month = monthBucket();
  switch (context) {
    case 'chat':
      return `chat/${safeConversationId(conversationId)}/${month}`;
    case 'feedback':
      return `feedback/${month}`;
    case 'dating':
      return `dating/${month}`;
    // 自动拦截的图片留证：不进群、不给作者，只给后台复核，所以单独隔离一档
    case 'blocked':
      return `blocked/${month}`;
    case 'avatar':
    default:
      return 'avatars';
  }
}

// 磁盘绝对路径。
export function uploadAbsDir(relDir: string): string {
  return path.join(process.cwd(), 'uploads', ...relDir.split('/'));
}

// 对外可访问 URL。
export function uploadUrl(relDir: string, fileName: string): string {
  return `/uploads/${relDir}/${fileName}`;
}

// 站内上传图片地址校验：必须落在 /uploads/ 下，允许任意层级子目录（chat/<会话>/<年月>/…）。
// 只拦截真正危险的部分（目录穿越、反斜杠、空段、控制字符、外链），不对字符做白名单，
// 否则目录结构一变（新增层级 / 中文名 / 后缀变化）就会静默把合法路径判成非法。
export function isUploadUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  if (url.length === 0 || url.length > 300) return false;
  if (!url.startsWith('/uploads/')) return false;
  if (/[\u0000-\u001f\\]/.test(url)) return false; // 控制字符与反斜杠
  if (url.includes('..') || url.includes('//')) return false; // 目录穿越与空段
  return true;
}

// 头像字段历史上承载了两种语义，校验时要一起接受：
//   1) 图片地址：新版 /uploads/avatars/…、旧版 /avatars/…、站内静态图 /icon.svg
//   2) 系统给游客随机分配的色块颜色（#RRGGBB）——不是图片，
//      UserAvatar 会把它当底色渲染成「色块 + 昵称后两位」
// 编辑资料时前端会把当前头像原样带上，若只认 /uploads/ 与 /avatars/，
// 游客升级上来的账号一保存就会被判「头像地址不合法」。
export function isAvatarUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const value = url.trim();
  if (!value || value.length > 300) return false;
  if (/[\u0000-\u001f\\]/.test(value)) return false; // 控制字符与反斜杠
  if (value.includes('..') || value.includes('//')) return false; // 目录穿越、空段、协议相对外链
  // 系统默认色块头像
  if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value)) return true;
  // 站内图片：/uploads/…、/avatars/…，以及 /icon.svg 这类静态资源
  return value.startsWith('/');
}
