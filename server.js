// 自定义 HTTPS 服务器，同时监听 HTTP(80) 与 HTTPS(443)
// dev 模式：NODE_ENV=development，自动使用 next-dev-server（无需先 build）
// start 模式：NODE_ENV=production，使用 next start 编译后的 NextServer
// 证书默认从项目根目录 ssl/ 读取，也可通过环境变量覆盖：
//   SSL_CERT / SSL_KEY / PORT / HTTPS_PORT / HOST

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');

const rootDir = __dirname;
const certPath = process.env.SSL_CERT || path.join(rootDir, 'ssl', 'server.pem');
const keyPath = process.env.SSL_KEY || path.join(rootDir, 'ssl', 'server.key');

const httpPort = Number(process.env.PORT || 80);
const httpsPort = Number(process.env.HTTPS_PORT || 443);
const hostname = process.env.HOST || '0.0.0.0';
const isDev = process.env.NODE_ENV !== 'production';

// 使用 Next 官方推荐的入口：require('next') 返回一个工厂函数
const Next = require('next');

async function main() {
  const app = Next({
    dev: isDev,
    dir: rootDir,
    port: httpsPort,
    hostname,
  });

  await app.prepare();
  const handler = app.getRequestHandler();

  const httpsOpts = {
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath),
    minVersion: 'TLSv1.2',
  };

  http.createServer(handler).listen(httpPort, hostname, () => {
    console.log(`▲ HTTP  已就绪 http://${hostname}:${httpPort}`);
  });

  https.createServer(httpsOpts, handler).listen(httpsPort, hostname, () => {
    console.log(`▲ HTTPS 已就绪 https://${hostname}:${httpsPort}`);
  });
}

main().catch((err) => {
  console.error('启动 HTTPS 服务失败:', err);
  process.exit(1);
});
