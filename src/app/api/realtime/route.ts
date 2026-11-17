import { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { subscribe, type RealtimeEvent } from '@/lib/realtime';

// SSE 长连接：读取 Cookie 会话，天然动态，不会缓存

// 心跳间隔：低于常见网关的 60s 空闲超时
const HEARTBEAT_MS = 25_000;

export async function GET(req: NextRequest) {
  // 复用 Cookie 会话鉴权，未登录时自动创建游客身份
  const user = await getCurrentUser();
  const encoder = new TextEncoder();

  let closed = false;
  let unsubscribe: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: RealtimeEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          closed = true;
        }
      };

      // 先回一条 connected，客户端可立即确认连接建立
      send({ type: 'connected' });
      unsubscribe = subscribe(user.id, send);

      const heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(': keep-alive\n\n'));
        } catch {
          closed = true;
        }
      }, HEARTBEAT_MS);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe?.();
        unsubscribe = null;
        try {
          controller.close();
        } catch {
          // 已关闭时忽略
        }
      };

      req.signal.addEventListener('abort', cleanup);
    },
    cancel() {
      closed = true;
      unsubscribe?.();
      unsubscribe = null;
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      // 关闭反向代理缓冲，保证事件即时下发
      'X-Accel-Buffering': 'no',
    },
  });
}
