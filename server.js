// 自定义 HTTPS 服务器，同时监听 HTTP(80) 与 HTTPS(443)
// dev 模式：NODE_ENV=development，自动使用 next-dev-server（无需先 build）
// start 模式：NODE_ENV=production，使用 next start 编译后的 NextServer
// 证书默认从项目根目录 ssl/ 读取，也可通过环境变量覆盖：
//   SSL_CERT / SSL_KEY / PORT / HTTPS_PORT / HOST
//
// 同时在 /ws 提供 WebSocket 长连接：
// - 广播只下发「事件标识」（type + conversationId），客户端收到后自己拉接口，
//   消息体、撤回/已读状态一律以 REST 读到的数据为准，避免前后端各存一份；
// - 发送由本进程带上用户 Cookie 调用站内消息接口，业务逻辑与校验仍集中在 API 里。

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');
const { WebSocketServer } = require('ws');

const rootDir = __dirname;
const certPath = process.env.SSL_CERT || path.join(rootDir, 'ssl', 'server.pem');
const keyPath = process.env.SSL_KEY || path.join(rootDir, 'ssl', 'server.key');

const httpPort = Number(process.env.PORT || 80);
const httpsPort = Number(process.env.HTTPS_PORT || 443);
const hostname = process.env.HOST || '0.0.0.0';
const isDev = process.env.NODE_ENV !== 'production';

// 使用 Next 官方推荐的入口：require('next') 返回一个工厂函数
const Next = require('next');

// 心跳间隔：及时发现半开连接
const WS_HEARTBEAT_MS = 25_000;
// 完整会话复核间隔：心跳里除了查 JWT 过期，还要定期确认用户仍然存在
const WS_SESSION_RECHECK_MS = 5 * 60_000;
const SESSION_COOKIE = 'firefly-session';
// 会话失效时的关闭码：客户端据此判断「需要重新登录」而不是普通断线
const WS_CLOSE_AUTH = 4401;
// 允许广播的事件类型（白名单）
const BROADCAST_TYPES = new Set(['connected', 'message', 'conversation', 'pending']);

async function main() {
  const app = Next({
    dev: isDev,
    dir: rootDir,
    port: httpsPort,
    hostname,
  });

  await app.prepare();
  const handler = app.getRequestHandler();

  // 与 Next 侧保持同一份签名密钥：未配置时生成一次临时密钥（重启后登录态失效）
  if (!process.env.AUTH_SECRET) {
    process.env.AUTH_SECRET = require('node:crypto').randomBytes(48).toString('hex');
    console.warn('[安全警告] 未配置 AUTH_SECRET，本次启动使用临时随机密钥。');
  }

  const httpsOpts = {
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath),
    minVersion: 'TLSv1.2',
  };

  // ------- WebSocket -------
  const wss = new WebSocketServer({ noServer: true });
  // dev 模式下 Next 的 HMR 也走 upgrade，非 /ws 的请求交回 Next 处理
  const nextUpgradeHandler = app.getUpgradeHandler?.();

  // 供 API 侧的 publish 调用：把会话/消息变更广播给所有在线连接
  // 只转发事件标识，不转发任何消息内容 —— 消息体统一由客户端重新拉 REST 接口获取，
  // 这样撤回、已读状态永远不会出现「socket 推了一份、REST 读到另一份」的分叉。
  globalThis.__fireflyWsBroadcast = (event) => {
    if (!event || !BROADCAST_TYPES.has(event.type)) return;
    if (event.type === 'message') {
      if (typeof event.conversationId !== 'string' || !event.conversationId) return;
    }
    const out =
      event.type === 'message'
        ? { type: 'message', conversationId: event.conversationId }
        : { type: event.type };
    const payload = JSON.stringify(out);
    for (const ws of wss.clients) {
      if (ws.readyState === ws.OPEN) ws.send(payload);
    }
  };

  // 校验会话 Cookie，返回 { ok, userId, expiresAt, reason }
  // 与 REST 侧 getSessionUser 使用同一个密钥、同一份 JWT 有效期
  async function verifySession(cookieHeader) {
    const match = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`).exec(cookieHeader || '');
    const secret = process.env.AUTH_SECRET;
    if (!match || !secret) return { ok: false, reason: 'missing' };

    let token;
    try {
      token = decodeURIComponent(match[1]);
    } catch {
      return { ok: false, reason: 'invalid' };
    }

    try {
      // jose 为 ESM 包，CJS 中按需动态引入
      const { jwtVerify } = await import('jose');
      const { payload } = await jwtVerify(token, new TextEncoder().encode(secret));
      const uid = Number(payload.uid);
      if (!Number.isInteger(uid) || uid <= 0) return { ok: false, reason: 'invalid' };
      return {
        ok: true,
        userId: uid,
        expiresAt: typeof payload.exp === 'number' ? payload.exp * 1000 : null,
      };
    } catch (err) {
      const expired = err && (err.code === 'ERR_JWT_EXPIRED' || err.name === 'JWTExpired');
      return { ok: false, reason: expired ? 'expired' : 'invalid' };
    }
  }

  // 会话失效：先告知客户端（便于给出「请重新登录」提示），再用专用关闭码断开
  function closeForAuth(ws, reason = 'expired') {
    if (ws.authClosed) return;
    ws.authClosed = true;
    try {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ type: 'session_expired', reason }));
        ws.close(WS_CLOSE_AUTH, reason);
      }
    } catch {
      ws.terminate();
    }
  }

  // 完整复核：JWT 仍有效 + 用户未被注销（与 REST 的 getSessionUser 对齐）
  async function revalidateSession(ws) {
    const session = await verifySession(ws.cookieHeader);
    if (!session.ok) {
      closeForAuth(ws, session.reason === 'expired' ? 'expired' : 'invalid');
      return;
    }
    if (session.userId !== ws.userId) {
      closeForAuth(ws, 'changed');
      return;
    }
    ws.sessionExpiresAt = session.expiresAt;

    try {
      const res = await fetch(`http://127.0.0.1:${httpPort}/api/auth/me?peek=1`, {
        headers: { cookie: ws.cookieHeader },
      });
      // 接口异常不代表会话失效，只有明确返回「无用户」才断开
      if (!res.ok) return;
      const data = await res.json().catch(() => undefined);
      if (data === null) closeForAuth(ws, 'revoked');
    } catch {
      // 忽略网络抖动，下一轮心跳继续复核
    }
  }

  // 通过站内消息接口发送，复用敏感词、封禁、刷屏等全部校验
  async function sendMessage(ws, msg) {
    const requestId = msg.requestId;
    const conversationId = typeof msg.conversationId === 'string' ? msg.conversationId : '';
    const reply = (result) => {
      if (ws.readyState !== ws.OPEN) return;
      ws.send(JSON.stringify({ type: 'send_ack', requestId, ...result }));
    };

    if (!conversationId) {
      reply({ ok: false, error: '会话不存在' });
      return;
    }

    // 发送前先查会话：socket 里保存的是握手时的 Cookie，可能已经过期。
    // 若直接转发给 REST，过期身份会被当成「未登录」重新创建游客，导致消息写到另一个人名下。
    const session = await verifySession(ws.cookieHeader);
    if (!session.ok) {
      reply({ ok: false, authExpired: true, error: '登录已过期，请重新登录' });
      closeForAuth(ws, session.reason === 'expired' ? 'expired' : 'invalid');
      return;
    }
    ws.sessionExpiresAt = session.expiresAt;

    const headers = {
      'Content-Type': 'application/json',
      cookie: ws.cookieHeader || '',
    };
    if (ws.clientIp) headers['x-forwarded-for'] = ws.clientIp;

    try {
      const res = await fetch(
        `http://127.0.0.1:${httpPort}/api/conversations/${encodeURIComponent(conversationId)}/messages`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            content: msg.content,
            imageUrl: msg.imageUrl,
            replyToId: msg.replyToId,
          }),
        },
      );
      const data = await res.json().catch(() => null);
      reply({ ok: res.ok, status: res.status, data });
      // REST 侧判定登录态失效时，同步收掉这条已经失去身份的连接
      if (res.status === 401) closeForAuth(ws, 'expired');
    } catch {
      reply({ ok: false, error: '发送失败，请重试' });
    }
  }

  function handleUpgrade(req, socket, head) {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname !== '/ws') {
      if (nextUpgradeHandler) nextUpgradeHandler(req, socket, head);
      else socket.destroy();
      return;
    }

    verifySession(req.headers.cookie)
      .then((session) => {
        if (!session.ok) {
          socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
          socket.destroy();
          return;
        }
        wss.handleUpgrade(req, socket, head, (ws) => {
          ws.userId = session.userId;
          ws.sessionExpiresAt = session.expiresAt;
          ws.sessionCheckedAt = Date.now();
          ws.cookieHeader = req.headers.cookie || '';
          ws.clientIp =
            (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
            req.socket.remoteAddress ||
            '';
          wss.emit('connection', ws, req);
        });
      })
      .catch(() => socket.destroy());
  }

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.authClosed = false;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.send(JSON.stringify({ type: 'connected' }));

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ping') {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: 'pong' }));
        return;
      }
      if (ws.authClosed) return;
      if (msg.type === 'send') sendMessage(ws, msg);
    });
  });

  // 心跳：除了探活，还要按 REST 同一套规则校验会话。
  // 否则 socket 活着、Cookie 已过期时，发送会以「无身份」落到 REST，写入失败或身份被替换。
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;

      // JWT 自身过期：立刻断开，让客户端改用新 Cookie 重新握手
      if (ws.sessionExpiresAt && Date.now() >= ws.sessionExpiresAt) {
        closeForAuth(ws, 'expired');
        continue;
      }

      ws.ping();

      // 定期完整复核（签名 + 用户是否仍存在），覆盖密钥轮换、账号注销等情况
      if (Date.now() - (ws.sessionCheckedAt || 0) >= WS_SESSION_RECHECK_MS) {
        ws.sessionCheckedAt = Date.now();
        void revalidateSession(ws);
      }
    }
  }, WS_HEARTBEAT_MS);

  const httpServer = http.createServer(handler);
  const httpsServer = https.createServer(httpsOpts, handler);

  httpServer.on('upgrade', handleUpgrade);
  httpsServer.on('upgrade', handleUpgrade);

  httpServer.listen(httpPort, hostname, () => {
    console.log(`▲ HTTP  已就绪 http://${hostname}:${httpPort}`);
  });

  httpsServer.listen(httpsPort, hostname, () => {
    console.log(`▲ HTTPS 已就绪 https://${hostname}:${httpsPort}`);
  });

  const shutdown = () => {
    clearInterval(heartbeat);
    wss.close();
    httpServer.close();
    httpsServer.close();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('启动 HTTPS 服务失败:', err);
  process.exit(1);
});
