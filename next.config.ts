import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // 允许通过局域网 IP 访问开发服务器的静态资源
  // 关闭左下角的 Next.js 开发指示器悬浮按钮
  devIndicators: false,
  allowedDevOrigins: ["10.22.0.117", "localhost", "127.0.0.1", "www.testauto.cn"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
