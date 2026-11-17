// 进程内实时事件总线：配合 SSE 长连接向前端推送变更，替代定时轮询。
// 仅适用于单实例部署（当前 server.js 以单进程运行）。

export type RealtimeEvent =
  | { type: 'connected' }
  // 某个会话有新消息 / 消息被撤回
  | { type: 'message'; conversationId: string }
  // 会话列表相关变更（新建私聊、成员变化、公告、删除会话等）
  | { type: 'conversation' }
  // 入群申请有新增或处理结果
  | { type: 'pending' };

type Listener = (event: RealtimeEvent) => void;

// 开发模式热更新会重新执行模块，挂到 globalThis 上避免已建立的连接丢失监听器
const globalForRealtime = globalThis as unknown as {
  __fireflyRealtime?: Map<number, Set<Listener>>;
};

const listeners =
  globalForRealtime.__fireflyRealtime ?? new Map<number, Set<Listener>>();
globalForRealtime.__fireflyRealtime = listeners;

// 订阅指定用户的事件，返回取消订阅函数
export function subscribe(userId: number, listener: Listener): () => void {
  const set = listeners.get(userId) ?? new Set<Listener>();
  set.add(listener);
  listeners.set(userId, set);

  return () => {
    set.delete(listener);
    if (set.size === 0) listeners.delete(userId);
  };
}

// 广播事件：目前事件只包含极少量标识信息，统一广播，客户端按需拉取数据
export function publish(event: RealtimeEvent) {
  for (const set of listeners.values()) {
    for (const listener of set) {
      try {
        listener(event);
      } catch {
        // 单个连接异常不影响其他连接
      }
    }
  }
}
