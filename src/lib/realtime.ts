// 服务端变更通知：API 写入数据后调用 publish，由 server.js 注入的广播函数
// 通过 /ws 长连接推送给在线客户端（连接由 server.js 统一维护）。

export type RealtimeEvent =
  | { type: 'connected' }
  // 某个会话有新消息 / 消息被撤回
  | { type: 'message'; conversationId: string }
  // 会话列表相关变更（新建私聊、成员变化、公告、删除会话等）
  | { type: 'conversation' }
  // 入群申请有新增或处理结果
  | { type: 'pending' };

type WsBroadcast = (event: RealtimeEvent) => void;

const globalScope = globalThis as unknown as {
  __fireflyWsBroadcast?: WsBroadcast;
};

// 广播事件：只带标识，不带业务数据。
// 客户端收到后重新拉 REST 接口，消息体与撤回/已读状态始终只有服务端一份，
// 避免「socket 推过来的副本」和「接口读到的状态」对不上。
export function publish(event: RealtimeEvent) {
  const payload: RealtimeEvent =
    event.type === 'message'
      ? { type: 'message', conversationId: event.conversationId }
      : { type: event.type };
  globalScope.__fireflyWsBroadcast?.(payload);
}
