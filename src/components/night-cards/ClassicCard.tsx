'use client';

// 模板一「提灯」：最初的墨绿底 + 大号暖黄数字，左侧对齐，信息密度最高。

import { SANS, SERIF, splitQuote, summaryText, type NightCardData } from './shared';

const ACCENT = '#F2C14E';
const TEXT = '#E8EFE8';
const MUTED = '#9FB3A6';

// 固定坐标的萤火，避开文字区，保证导出时也是同一张图
const FIREFLIES = [
  [468, 122, 2.2, 0.6],
  [520, 168, 1.5, 0.42],
  [556, 248, 1.8, 0.5],
  [566, 372, 1.3, 0.34],
  [534, 520, 2.0, 0.46],
  [556, 604, 1.4, 0.3],
  [32, 246, 1.4, 0.32],
  [36, 700, 1.5, 0.36],
  [116, 744, 1.6, 0.3],
  [300, 728, 1.3, 0.26],
  [492, 740, 1.7, 0.38],
] as const;

export default function ClassicCard({
  data,
  svgRef,
}: {
  data: NightCardData;
  svgRef: (el: SVGSVGElement | null) => void;
}) {
  const { people, messages, line, dateLabel, nextLabel } = data;
  const quoteRows = splitQuote(line);
  const QUOTE_LINE = 40;
  const quoteBarHeight = QUOTE_LINE * (quoteRows.length - 1) + 36;

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 600 800"
      role="img"
      aria-label={`今日提灯 ${people} 人。${line} ${nextLabel}`}
      className="block h-full w-full"
    >
      <defs>
        <linearGradient id="nc-lamp-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0A1511" />
          <stop offset="0.55" stopColor="#0E1D16" />
          <stop offset="1" stopColor="#12271C" />
        </linearGradient>
        <radialGradient id="nc-lamp-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor={ACCENT} stopOpacity="0.2" />
          <stop offset="1" stopColor={ACCENT} stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="600" height="800" fill="url(#nc-lamp-bg)" />
      <ellipse cx="300" cy="196" rx="286" ry="220" fill="url(#nc-lamp-glow)" />
      <circle cx="300" cy="196" r="150" fill="none" stroke={ACCENT} strokeOpacity="0.055" />
      <circle cx="300" cy="196" r="212" fill="none" stroke={ACCENT} strokeOpacity="0.035" />

      {FIREFLIES.map(([x, y, r, o], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={r * 5} fill={ACCENT} opacity={o * 0.16} />
          <circle cx={x} cy={y} r={r} fill={ACCENT} opacity={o} />
        </g>
      ))}

      {/* 页眉 */}
      <circle cx="50" cy="54" r="14" fill={ACCENT} opacity="0.12" />
      <circle cx="50" cy="54" r="5.5" fill={ACCENT} />
      <text
        x="74"
        y="59"
        fontFamily={SANS}
        fontSize="13.5"
        letterSpacing="3"
        fill="#CBD8CE"
        opacity="0.68"
      >
        FIREFLY
      </text>
      <text x="550" y="59" textAnchor="end" fontFamily={SANS} fontSize="15" fill={MUTED}>
        {dateLabel}
      </text>
      <line x1="50" y1="90" x2="550" y2="90" stroke={TEXT} strokeOpacity="0.08" />

      {/* 今日提灯 */}
      <text
        x="50"
        y="146"
        fontFamily={SANS}
        fontSize="16"
        letterSpacing="3"
        fill={ACCENT}
        opacity="0.92"
      >
        今日提灯
      </text>
      <text x="50" y="268" fontFamily={SERIF} fontSize="108" fill={ACCENT}>
        {people}
        <tspan fontFamily={SANS} fontSize="23" fill={TEXT} fillOpacity="0.62" dx="9" dy="-6">
          人
        </tspan>
      </text>
      <text x="50" y="306" fontFamily={SANS} fontSize="16.5" fill={MUTED}>
        {summaryText(people, messages)}
      </text>
      <line x1="50" y1="336" x2="550" y2="336" stroke={TEXT} strokeOpacity="0.08" />

      {/* 今日热梗 */}
      <text
        x="50"
        y="376"
        fontFamily={SANS}
        fontSize="16"
        letterSpacing="3"
        fill={MUTED}
        opacity="0.92"
      >
        今日热梗
      </text>
      <rect
        x="50"
        y="400"
        width="3"
        height={quoteBarHeight}
        rx="1.5"
        fill={ACCENT}
        opacity="0.9"
      />
      {quoteRows.map((row, i) => (
        <text key={i} x="70" y={428 + i * QUOTE_LINE} fontFamily={SERIF} fontSize="28" fill={TEXT}>
          {row}
        </text>
      ))}

      {/* 中下部的萤火轨迹：填补短文案时的留白，不抢正文 */}
      <circle cx="478" cy="500" r="96" fill="none" stroke={ACCENT} strokeOpacity="0.05" />
      <circle cx="478" cy="500" r="62" fill="none" stroke={ACCENT} strokeOpacity="0.035" />
      <circle cx="382" cy="500" r="1.6" fill={ACCENT} opacity="0.3" />
      <circle cx="574" cy="500" r="1.3" fill={ACCENT} opacity="0.22" />
      <circle cx="478" cy="596" r="1.4" fill={ACCENT} opacity="0.26" />

      {/* 底部 */}
      <line x1="50" y1="612" x2="550" y2="612" stroke={TEXT} strokeOpacity="0.07" />
      <text x="50" y="672" fontFamily={SERIF} fontSize="33" fill={ACCENT}>
        {nextLabel}
      </text>
      <text x="50" y="704" fontFamily={SANS} fontSize="15.5" fill={MUTED}>
        下班之后，各自休息
      </text>

      <line x1="50" y1="736" x2="550" y2="736" stroke={TEXT} strokeOpacity="0.07" />
      <text
        x="300"
        y="767"
        textAnchor="middle"
        fontFamily={SANS}
        fontSize="15"
        letterSpacing="2.2"
        fill={TEXT}
        opacity="0.55"
      >
        景天 · 偷一点空闲
      </text>
    </svg>
  );
}
