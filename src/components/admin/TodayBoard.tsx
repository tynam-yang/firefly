'use client';

// 今日运营快照：一个面板讲完「今天过得怎么样」
// 人气 / 对话 / 玩法 / 风控 四行，每项给今日、昨日、近 7 天三档参照，
// 底部再补一行存量（池中 / 墙上 / 在架 / 待处理），避免今日为 0 时整块看着像坏了。

import { MessageSquare, RefreshCw, ShieldAlert, Sparkles, Users } from 'lucide-react';

export type TodayMetric = {
  key: string;
  label: string;
  unit: string;
  cluster: string;
  today: number;
  prev: number;
  week: number;
};

export type TodayGroup = {
  key: 'people' | 'talk' | 'play' | 'risk' | string;
  label: string;
  caption: string;
  metrics: TodayMetric[];
};

export type TodaySnapshot = {
  date: string;
  weekday: string;
  generatedAt: string;
  empty: boolean;
  stock: {
    driftPool?: number;
    wishOpen?: number;
    datingOpen?: number;
    pendingReports?: number;
    groups?: number;
    registered?: number;
  };
  groups: TodayGroup[];
};

const GROUP_ICON: Record<string, typeof Users> = {
  people: Users,
  talk: MessageSquare,
  play: Sparkles,
  risk: ShieldAlert,
};

function num(v: number) {
  return v.toLocaleString('zh-CN');
}

function formatDate(date: string) {
  const [, m, d] = date.split('-');
  if (!m || !d) return date;
  return `${Number(m)} 月 ${Number(d)} 日`;
}

function formatClock(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// 连续同 cluster 的指标合成一组，玩法那行才分得清漂流瓶 / 许愿墙 / 相亲区
function toClusters(metrics: TodayMetric[]) {
  const clusters: { label: string; metrics: TodayMetric[] }[] = [];
  for (const m of metrics) {
    const last = clusters[clusters.length - 1];
    if (last && last.label === m.cluster) last.metrics.push(m);
    else clusters.push({ label: m.cluster, metrics: [m] });
  }
  return clusters;
}

function Metric({ m }: { m: TodayMetric }) {
  const diff = m.today - m.prev;
  const zero = m.today === 0;
  return (
    <div className="ff-today__metric" title={`昨日 ${num(m.prev)} · 近 7 天 ${num(m.week)}`}>
      <span className="ff-today__metric-label">{m.label}</span>
      <span className="ff-today__metric-value" data-zero={zero ? 'true' : undefined}>
        {num(m.today)}
        {m.unit && <em>{m.unit}</em>}
        {diff !== 0 && (
          <i className={diff > 0 ? 'is-up' : 'is-down'}>{diff > 0 ? `+${diff}` : diff}</i>
        )}
      </span>
      <span className="ff-today__metric-ref">
        昨 {num(m.prev)} · 7日 {num(m.week)}
      </span>
    </div>
  );
}

export default function TodayBoard({
  data,
  loading,
  onRefresh,
}: {
  data: TodaySnapshot | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  if (!data) {
    return (
      <section className="ff-today" aria-busy="true">
        <div className="ff-today__head">
          <div>
            <h2 className="ff-today__title">今日运营</h2>
            <p className="ff-today__sub">正在汇总今天的数字…</p>
          </div>
        </div>
        <div className="ff-today__skeleton">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="ff-today__skeleton-row" />
          ))}
        </div>
      </section>
    );
  }

  const find = (group: string, key: string) =>
    data.groups.find((g) => g.key === group)?.metrics.find((m) => m.key === key)?.today ?? 0;

  const active = find('people', 'active');
  const registeredActive = find('people', 'registeredActive');
  const guestActive = find('people', 'guestActive');
  const groupMsg = find('talk', 'groupMsg');
  const privateMsg = find('talk', 'privateMsg');
  const playCount = [
    'driftThrow',
    'driftFish',
    'wishPost',
    'wishReply',
    'datingCreate',
    'datingComment',
  ].reduce((sum, key) => sum + find('play', key), 0);
  const newReports = find('risk', 'newReports');
  const pending = data.stock.pendingReports ?? 0;

  const stock = [
    { label: '漂流瓶池中', value: data.stock.driftPool ?? 0 },
    { label: '许愿墙挂着', value: data.stock.wishOpen ?? 0 },
    { label: '相亲在架', value: data.stock.datingOpen ?? 0 },
    { label: '待处理举报', value: pending, alert: pending > 0 },
    { label: '群聊', value: data.stock.groups ?? 0 },
    { label: '注册用户', value: data.stock.registered ?? 0 },
  ];

  return (
    <section className="ff-today">
      <header className="ff-today__head">
        <div className="ff-today__heading">
          <h2 className="ff-today__title">今日运营</h2>
          <p className="ff-today__sub">
            {formatDate(data.date)} · {data.weekday} · 人气 / 对话 / 玩法 / 风控
          </p>
        </div>
        <div className="ff-today__tools">
          <span className="ff-today__stamp">{formatClock(data.generatedAt)} 更新</span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="ff-today__refresh"
            aria-label="刷新今日运营数据"
          >
            <RefreshCw className={loading ? 'is-spinning' : undefined} />
            刷新
          </button>
        </div>
      </header>

      <p className="ff-today__line">
        今天来了 <strong>{num(active)}</strong> 人（注册 {num(registeredActive)} · 游客{' '}
        {num(guestActive)}），发出 <strong>{num(groupMsg + privateMsg)}</strong> 条消息，三区互动{' '}
        <strong>{num(playCount)}</strong> 次；新增举报 <strong>{num(newReports)}</strong> 条，
        待处理 <strong>{num(pending)}</strong> 条。
      </p>

      <div className="ff-today__rows">
        {data.groups.map((group) => {
          const Icon = GROUP_ICON[group.key] ?? Sparkles;
          const clusters = toClusters(group.metrics);
          return (
            <div key={group.key} className="ff-today__row">
              <div className="ff-today__dim">
                <span className="ff-today__dim-icon">
                  <Icon strokeWidth={1.8} aria-hidden="true" />
                </span>
                <span className="ff-today__dim-text">
                  <strong>{group.label}</strong>
                  <em>{group.caption}</em>
                </span>
              </div>

              <div className="ff-today__cells">
                {clusters.map((cluster) => (
                  <div key={cluster.label || 'default'} className="ff-today__cluster">
                    {cluster.label && (
                      <span className="ff-today__cluster-label">{cluster.label}</span>
                    )}
                    <div className="ff-today__cluster-cells">
                      {cluster.metrics.map((m) => (
                        <Metric key={m.key} m={m} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <footer className="ff-today__stock">
        <span className="ff-today__stock-title">存量</span>
        {stock.map((item) => (
          <span
            key={item.label}
            className="ff-today__stock-item"
            data-alert={item.alert ? 'true' : undefined}
          >
            {item.label}
            <strong>{num(item.value)}</strong>
          </span>
        ))}
      </footer>
    </section>
  );
}
