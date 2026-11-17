// IP 归属地解析：用于登录日志展示城市
// 采用 ip-api.com 批量接口，结果缓存到内存并按需回写登录日志

const cache = new Map<string, string>();

const PRIVATE_IP =
  /^(10\.|127\.|0\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|169\.254\.|::1$|fe80:|fc00:|fd[0-9a-f]{2}:)/i;

export function isPrivateIp(ip: string) {
  return PRIVATE_IP.test(ip);
}

type IpApiItem = {
  status: string;
  country?: string;
  regionName?: string;
  city?: string;
  query: string;
};

// 把一批 IP 解析成城市名；无法解析时返回空字符串
export async function resolveCities(ips: string[]) {
  const unique = [...new Set(ips.filter(Boolean))];
  const missing = unique.filter((ip) => !isPrivateIp(ip) && !cache.has(ip));

  for (let i = 0; i < missing.length; i += 100) {
    const chunk = missing.slice(i, i + 100);
    try {
      const res = await fetch(
        'http://ip-api.com/batch?lang=zh-CN&fields=status,country,regionName,city,query',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(chunk.map((ip) => ({ query: ip }))),
          signal: AbortSignal.timeout(3000),
        },
      );
      if (!res.ok) continue;

      const list = (await res.json()) as IpApiItem[];
      for (const item of list) {
        if (item.status !== 'success') {
          cache.set(item.query, '');
          continue;
        }
        const city = item.city || item.regionName || item.country || '';
        const label =
          item.country === '中国' || !item.country
            ? city
            : [item.country, city].filter(Boolean).join(' · ');
        cache.set(item.query, label);
      }
    } catch {
      // 网络不可用时不影响日志展示，下次访问再试
    }
  }

  const result: Record<string, string> = {};
  for (const ip of unique) {
    result[ip] = isPrivateIp(ip) ? '本地/内网' : cache.get(ip) ?? '';
  }
  return result;
}
