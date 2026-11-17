// 自定义 HTTPS 服务器，同时监听 HTTP(80) 与 HTTPS(443)
// dev 模式：NODE_ENV=development，自动使用 next-dev-server（无需先 build）
// start 模式：NODE_ENV=production，使用 next start 编译后的 NextServer
// 证书默认从项目根目录 ssl/ 读取，也可通过环境变量覆盖：
//   SSL_CERT / SSL_KEY / PORT / HTTPS_PORT / HOST
//
// 同时在 /ws 提供 WebSocket 长连接：消息收发都走这条连接，
// 发送时由本进程以用户 Cookie 调用站内消息接口，业务逻辑仍集中在 API 里。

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
  globalThis.__fireflyWsBroadcast = (event) => {
    const payload = JSON.stringify(event);
    for (const ws of wss.clients) {
      if (ws.readyState === ws.OPEN) ws.send(payload);
    }
  };

  // 校验升级请求里的会话 Cookie，返回登录用户 ID
  async function getUserId(cookieHeader) {
    const match = /(?:^|;\s*)firefly-session=([^;]+)/.exec(cookieHeader || '');
    const secret = process.env.AUTH_SECRET;
    if (!match || !secret) return null;

    try {
      // jose 为 ESM 包，CJS 中按需动态引入
      const { jwtVerify } = await import('jose');
      const { payload } = await jwtVerify(
        decodeURIComponent(match[1]),
        new TextEncoder().encode(secret),
      );
      const uid = Number(payload.uid);
      return Number.isInteger(uid) && uid > 0 ? uid : null;
    } catch {
      return null;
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

    getUserId(req.headers.cookie)
      .then((userId) => {
        if (!userId) {
          socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
          socket.destroy();
          return;
        }
        wss.handleUpgrade(req, socket, head, (ws) => {
          ws.userId = userId;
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
      if (msg.type === 'send') sendMessage(ws, msg);
    });
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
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
