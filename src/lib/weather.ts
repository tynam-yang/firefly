// 天气查询：多源回退，免 Key 公共 API
// 回退顺序：Open-Meteo（数据最全，含当前温湿度）→ asilu（免 Key 聚合，含今日现象/高低温）→ wttr.in
// 任一源失败自动尝试下一个；全部失败返回 null，由调用方给出友好提示
// 不同源返回的字段完整度不同，结果里缺失的字段为 null，展示时按需显示

import { resolveCity } from './geo';

export type WeatherResult = {
  city: string;
  desc: string; // 天气现象
  icon: string; // emoji
  temp: number | null; // 当前温度
  feelsLike: number | null; // 体感温度
  humidity: number | null; // 湿度 %
  wind: number | null; // 风速 km/h
  windText: string | null; // 风向描述（asili 等源提供文本风向）
  high: number | null; // 今日最高温
  low: number | null; // 今日最低温
};

// WMO 天气代码 → 中文 + emoji（Open-Meteo 采用 WMO 代码）
const WMO_CODE: Record<number, { desc: string; icon: string }> = {
  0: { desc: '晴', icon: '☀️' },
  1: { desc: '大部晴朗', icon: '🌤️' },
  2: { desc: '局部多云', icon: '⛅' },
  3: { desc: '阴', icon: '☁️' },
  45: { desc: '雾', icon: '🌫️' },
  48: { desc: '冻雾', icon: '🌫️' },
  51: { desc: '小毛毛雨', icon: '🌦️' },
  53: { desc: '毛毛雨', icon: '🌦️' },
  55: { desc: '大毛毛雨', icon: '🌦️' },
  56: { desc: '冻毛毛雨', icon: '🌧️' },
  57: { desc: '强冻毛毛雨', icon: '🌧️' },
  61: { desc: '小雨', icon: '🌧️' },
  63: { desc: '中雨', icon: '🌧️' },
  65: { desc: '大雨', icon: '🌧️' },
  66: { desc: '冻雨', icon: '🌧️' },
  67: { desc: '强冻雨', icon: '🌧️' },
  71: { desc: '小雪', icon: '🌨️' },
  73: { desc: '中雪', icon: '🌨️' },
  75: { desc: '大雪', icon: '❄️' },
  77: { desc: '雪粒', icon: '🌨️' },
  80: { desc: '小阵雨', icon: '🌦️' },
  81: { desc: '阵雨', icon: '🌧️' },
  82: { desc: '强阵雨', icon: '⛈️' },
  85: { desc: '小阵雪', icon: '🌨️' },
  86: { desc: '强阵雪', icon: '❄️' },
  95: { desc: '雷暴', icon: '⛈️' },
  96: { desc: '雷暴伴小冰雹', icon: '⛈️' },
  99: { desc: '雷暴伴大冰雹', icon: '⛈️' },
};

// wttr.in 自有天气代码 → 中文 + emoji
const WTTR_CODE: Record<number, { desc: string; icon: string }> = {
  113: { desc: '晴', icon: '☀️' },
  116: { desc: '局部多云', icon: '⛅' },
  119: { desc: '多云', icon: '☁️' },
  122: { desc: '阴', icon: '☁️' },
  143: { desc: '雾', icon: '🌫️' },
  176: { desc: '阵雨', icon: '🌦️' },
  179: { desc: '阵雪', icon: '🌨️' },
  182: { desc: '雨夹雪', icon: '🌨️' },
  185: { desc: '冻毛毛雨', icon: '🌧️' },
  200: { desc: '雷暴', icon: '⛈️' },
  227: { desc: '吹雪', icon: '🌨️' },
  230: { desc: '暴风雪', icon: '❄️' },
  248: { desc: '雾', icon: '🌫️' },
  260: { desc: '冻雾', icon: '🌫️' },
  263: { desc: '小毛毛雨', icon: '🌦️' },
  266: { desc: '毛毛雨', icon: '🌦️' },
  281: { desc: '冻雨', icon: '🌧️' },
  284: { desc: '强冻雨', icon: '🌧️' },
  293: { desc: '小雨', icon: '🌧️' },
  296: { desc: '中雨', icon: '🌧️' },
  299: { desc: '大雨', icon: '🌧️' },
  302: { desc: '暴雨', icon: '🌧️' },
  305: { desc: '大暴雨', icon: '⛈️' },
  308: { desc: '特大暴雨', icon: '⛈️' },
  311: { desc: '冻雨', icon: '🌧️' },
  314: { desc: '强冻雨', icon: '🌧️' },
  317: { desc: '雨夹雪', icon: '🌨️' },
  320: { desc: '强雨夹雪', icon: '🌨️' },
  323: { desc: '小雪', icon: '🌨️' },
  326: { desc: '中雪', icon: '🌨️' },
  329: { desc: '大雪', icon: '❄️' },
  332: { desc: '暴雪', icon: '❄️' },
  335: { desc: '吹雪', icon: '🌨️' },
  338: { desc: '强吹雪', icon: '🌨️' },
  350: { desc: '冰粒', icon: '🌨️' },
  353: { desc: '小阵雨', icon: '🌦️' },
  356: { desc: '阵雨', icon: '🌧️' },
  359: { desc: '强阵雨', icon: '⛈️' },
  362: { desc: '小阵雪', icon: '🌨️' },
  365: { desc: '中阵雪', icon: '🌨️' },
  368: { desc: '强阵雪', icon: '❄️' },
  371: { desc: '小冰粒', icon: '🌨️' },
  374: { desc: '中冰粒', icon: '🌨️' },
  377: { desc: '强冰粒', icon: '🌨️' },
  386: { desc: '雷阵雨', icon: '⛈️' },
  389: { desc: '强雷阵雨', icon: '⛈️' },
  392: { desc: '雷阵雪', icon: '⛈️' },
  395: { desc: '强雷阵雪', icon: '⛈️' },
};

// 按中文天气现象文本匹配 emoji（用于 asilu 等只给文本的源）
function iconForText(desc: string): string {
  if (/雷/.test(desc)) return '⛈️';
  if (/雪/.test(desc)) return '❄️';
  if (/雨/.test(desc)) return /阵雨|雷阵雨/.test(desc) ? '🌦️' : '🌧️';
  if (/雾|霾/.test(desc)) return '🌫️';
  if (/多云/.test(desc)) return '⛅';
  if (/阴/.test(desc)) return '☁️';
  if (/晴/.test(desc)) return '☀️';
  return '🌡️';
}

function wmoDesc(code: number): { desc: string; icon: string } {
  return WMO_CODE[code] ?? { desc: '未知', icon: '🌡️' };
}

function roundOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

async function fetchJson(url: string, timeoutMs = 5000): Promise<any> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': 'Mozilla/5.0 FireflyBot/1.0' },
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

// Open-Meteo：地理编码 + 天气（数据最全）
async function getFromOpenMeteo(city: string): Promise<WeatherResult | null> {
  const geo = await fetchJson(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      city,
    )}&count=1&language=zh&format=json`,
  );
  const place = geo?.results?.[0];
  if (!place?.latitude || !place?.longitude) return null;
  const data = await fetchJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min` +
      `&timezone=Asia%2FShanghai&forecast_days=1`,
  );
  const cur = data?.current;
  if (!cur) return null;
  const meta = wmoDesc(Number(cur.weather_code));
  const daily = data?.daily;
  return {
    city: place.name || city,
    desc: meta.desc,
    icon: meta.icon,
    temp: roundOrNull(cur.temperature_2m),
    feelsLike: roundOrNull(cur.apparent_temperature),
    humidity: roundOrNull(cur.relative_humidity_2m),
    wind: roundOrNull(cur.wind_speed_10m),
    windText: null,
    high: daily?.temperature_2m_max?.[0] != null ? roundOrNull(daily.temperature_2m_max[0]) : null,
    low: daily?.temperature_2m_min?.[0] != null ? roundOrNull(daily.temperature_2m_min[0]) : null,
  };
}

// asilu 聚合（免 Key，可达性好）：返回今日现象、高低温、风向文本
async function getFromAsilu(city: string): Promise<WeatherResult | null> {
  const data = await fetchJson(
    `https://query.asilu.com/weather/baidu/?city=${encodeURIComponent(city)}`,
  );
  const today = data?.weather?.[0];
  if (!today?.weather) return null;
  const m = String(today.temp || '').match(/(-?\d+)\s*\/\s*(-?\d+)/);
  const high = m ? Number(m[1]) : null;
  const low = m ? Number(m[2]) : null;
  const desc = String(today.weather);
  return {
    city: data?.city || city,
    desc,
    icon: iconForText(desc),
    temp: high, // 该源无当前温度，用最高温兜底展示
    feelsLike: null,
    humidity: null,
    wind: null,
    windText: today.wind ? String(today.wind) : null,
    high,
    low,
  };
}

// wttr.in 兜底
async function getFromWttr(city: string): Promise<WeatherResult | null> {
  const data = await fetchJson(`https://wttr.in/${encodeURIComponent(city)}?format=j1&lang=zh`);
  const cur = data?.current_condition?.[0];
  if (!cur) return null;
  const code = Number(cur.weatherCode);
  const meta = WTTR_CODE[code] ?? {
    desc: (cur.lang_zh?.[0]?.value || cur.weatherDesc?.[0]?.value || '未知') as string,
    icon: iconForText(String(cur.weatherDesc?.[0]?.value || '')),
  };
  const today = data?.weather?.[0];
  return {
    city,
    desc: meta.desc,
    icon: meta.icon,
    temp: roundOrNull(cur.temp_C),
    feelsLike: roundOrNull(cur.FeelsLikeC),
    humidity: roundOrNull(cur.humidity),
    wind: roundOrNull(cur.windspeedKmph),
    windText: null,
    high: today?.maxtempC != null ? roundOrNull(today.maxtempC) : null,
    low: today?.mintempC != null ? roundOrNull(today.mintempC) : null,
  };
}

/** 按城市名查询天气（Open-Meteo → asilu → wttr.in 依次回退） */
export async function getWeatherByCity(city: string): Promise<WeatherResult | null> {
  const name = city.trim();
  if (!name) return null;
  return (
    (await getFromOpenMeteo(name)) ??
    (await getFromAsilu(name)) ??
    (await getFromWttr(name))
  );
}

/** 按 IP 归属地查询天气：先解析 IP 对应城市，再查天气 */
export async function getWeatherByIp(ip: string): Promise<WeatherResult | null> {
  const city = await resolveCity(ip);
  if (!city) return null;
  return getWeatherByCity(city);
}
