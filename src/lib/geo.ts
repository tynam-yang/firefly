// IP 归属地解析：用于登录日志展示城市
// 主用 ip-api 批量接口，失败时依次用太平洋电脑网、ipwho.is 逐条兜底
// 只缓存解析成功的结果，失败的下次访问会重试（避免一次限流导致永久空城市）

const cache = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();

const PRIVATE_IP =
  /^(10\.|127\.|0\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|169\.254\.|::1$|fe80:|fc00:|fd[0-9a-f]{2}:)/i;

export function isPrivateIp(ip: string) {
  return PRIVATE_IP.test(ip);
}

// 解析单个 IP 的归属城市（供机器人天气等场景使用）：命中缓存立即返回，否则在线解析，最多等 4 秒
export async function resolveCity(ip: string): Promise<string> {
  const trimmed = (ip ?? '').trim();
  if (!trimmed || isPrivateIp(trimmed)) return '';
  if (cache.has(trimmed)) return cache.get(trimmed) as string;
  try {
    const result = await Promise.race([
      resolveOne(trimmed),
      new Promise<string | null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);
    return result ?? '';
  } catch {
    return '';
  }
}

type IpApiItem = {
  status: string;
  country?: string;
  regionName?: string;
  city?: string;
  query: string;
};

type IpWhoisItem = {
  success: boolean;
  country?: string;
  region?: string;
  city?: string;
};

type PconlineItem = {
  pro?: string;
  city?: string;
  addr?: string;
  err?: string;
};

// 国内只显示城市，国外带上国家前缀
function toLabel(country: string | undefined, region: string | undefined, city: string | undefined) {
  const place = (city || region || '').trim();
  const nation = (country || '').trim();
  const domestic = !nation || nation === '中国' || nation === 'China' || nation === '中國';
  if (domestic) return place || nation;
  return place ? `${nation} · ${place}` : nation;
}

// ip-api 批量接口：一次最多 100 个 IP
async function resolveBatch(ips: string[]) {
  const res = await fetch(
    'http://ip-api.com/batch?lang=zh-CN&fields=status,country,regionName,city,query',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ips.map((ip) => ({ query: ip }))),
      signal: AbortSignal.timeout(5000),
    },
  );
  if (!res.ok) return;

  const list = (await res.json()) as IpApiItem[];
  for (const item of list) {
    if (item.status !== 'success') continue;
    const label = toLabel(item.country, item.regionName, item.city);
    if (label) cache.set(item.query, label);
  }
}

// 太平洋电脑网：国内接口，返回 GBK 编码
async function resolvePconline(ip: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://whois.pconline.com.cn/ipJson.jsp?ip=${encodeURIComponent(ip)}&json=true`,
      { signal: AbortSignal.timeout(3000) },
    );
    if (!res.ok) return null;

    const text = new TextDecoder('gbk').decode(await res.arrayBuffer());
    const data = JSON.parse(text) as PconlineItem;
    if (data.err) return null;
    return (data.city || data.pro || data.addr || '').trim() || null;
  } catch {
    return null;
  }
}

// ipwho.is：HTTPS 接口，支持中文返回
async function resolveIpwhois(ip: string): Promise<string | null> {
  try {
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?lang=zh-CN`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;

    const data = (await res.json()) as IpWhoisItem;
    if (!data.success) return null;
    return toLabel(data.country, data.region, data.city) || null;
  } catch {
    return null;
  }
}

// 单个 IP 兜底解析，同一个 IP 并发请求只发一次
function resolveOne(ip: string) {
  const inflight = pending.get(ip);
  if (inflight) return inflight;

  const task = (async () => {
    const label = (await resolvePconline(ip)) ?? (await resolveIpwhois(ip));
    if (label) cache.set(ip, label);
    return label;
  })().finally(() => pending.delete(ip));

  pending.set(ip, task);
  return task;
}

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<unknown>) {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const item = items[cursor++];
      await fn(item);
    }
  });
  await Promise.all(workers);
}

// 把一批 IP 解析成城市名；无法解析时返回空字符串
export async function resolveCities(ips: string[]) {
  const unique = [...new Set(ips.map((ip) => ip.trim()).filter(Boolean))];
  const missing = unique.filter((ip) => !isPrivateIp(ip) && !cache.has(ip));

  for (let i = 0; i < missing.length; i += 100) {
    try {
      await resolveBatch(missing.slice(i, i + 100));
    } catch {
      // 网络不可用或限流时忽略，交给逐条兜底
    }
  }

  // 批量没拿到的逐个兜底，并发 4 避免阻塞日志列表；
  // 整体最多等 6 秒，超时的下次访问再试，不让后台页面卡住
  const unresolved = missing.filter((ip) => !cache.has(ip));
  await Promise.race([
    mapLimit(unresolved, 4, (ip) => resolveOne(ip)),
    new Promise((resolve) => setTimeout(resolve, 6000)),
  ]);

  const result: Record<string, string> = {};
  for (const ip of unique) {
    result[ip] = isPrivateIp(ip) ? '本地/内网' : cache.get(ip) ?? '';
  }
  return result;
}
