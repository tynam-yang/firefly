// 轻量行为埋点：只记录转化链路里的关键动作
//
// 设计取舍：
//   - 事件表不建外键，账号注销后聚合数据仍然完整；埋点异常一律吞掉，不能影响业务。
//   - 「每人每天一次」的事件用 dedupeKey 唯一索引去重，避免刷新页面把人数算成次数；
//     需要统计「次数」的事件（如速聊被拦）不设 dedupeKey，每次都记。
//   - day 按服务器本地时区算成 YYYY-MM-DD，留存与看板都直接用它聚合，无需再做时区换算。

import { prisma } from './prisma';

export type AnalyticsEventName =
  | 'visit' // 打开聊天页（活跃口径）
  | 'guest_enter' // 创建一个新的游客身份
  | 'guest_message' // 游客发出第一条消息（每人每天一次）
  | 'register_view' // 游客打开注册页
  | 'gate_speedchat' // 游客点速聊被注册墙拦住
  | 'gate_register' // 游客点击注册入口
  | 'register_complete' // 注册 / 升级成功
  | 'bottle_throw' // 漂流瓶：投放
  | 'bottle_fish' // 漂流瓶：捞取
  | 'bottle_reply' // 漂流瓶：回信
  | 'bottle_report' // 漂流瓶：举报
  | 'wish_post' // 许愿墙：许愿
  | 'wish_reply' // 许愿墙：回应
  | 'wish_done' // 许愿墙：作者收下愿望
  | 'wish_report' // 许愿墙：举报
  | 'dating_create' // 相亲区：发布资料
  | 'dating_remove' // 相亲区：下架资料
  | 'dating_comment' // 相亲区：留言
  | 'dating_report'; // 相亲区：举报

// 每人每天只记一次的事件：用于「人数」口径，避免刷新与连发消息放大
const DAILY_UNIQUE = new Set<AnalyticsEventName>([
  'visit',
  'guest_message',
  'register_view',
]);

/** 本地时区的 YYYY-MM-DD */
export function dayKey(at: Date = new Date()): string {
  const y = at.getFullYear();
  const m = String(at.getMonth() + 1).padStart(2, '0');
  const d = String(at.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 相对今天偏移 N 天的 dayKey（负数往前） */
export function dayOffset(days: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return dayKey(d);
}

/** 写一条事件；任何异常都不外抛 */
export async function trackEvent(params: {
  name: AnalyticsEventName;
  userId?: number | null;
  guest?: boolean;
  source?: string | null;
  at?: Date;
}): Promise<void> {
  const { name, userId = null, guest = false, source = null, at = new Date() } = params;
  const day = dayKey(at);
  const dedupe =
    DAILY_UNIQUE.has(name) && userId ? `${name}:${userId}:${day}` : null;

  try {
    await prisma.analyticsEvent.create({
      data: {
        name,
        userId,
        guest,
        source: source ? source.slice(0, 32) : null,
        day,
        dedupeKey: dedupe,
      },
    });
  } catch {
    // 命中 dedupeKey 唯一约束说明当天已经记过，其它错误按「埋点失败」忽略
  }
}
