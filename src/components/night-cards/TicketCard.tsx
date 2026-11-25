'use client';

// 模板四「车票」：深色底上放一张米色票根，中间一道虚线撕口，
// 上半张是数据，下半张是那句热梗，像一张「归林号」末班车票。

import { MONO, SANS, SERIF, splitQuote, summaryText, type NightCardData } from './shared';

const BG = '#0C161C';
const CREAM = '#F1E8D6';
const INK = '#23303A';
const INK_SOFT = '#6E7C82';
const INK_MUTED = '#8B7A5F';
const RUST = '#8A4B34';

export default function TicketCard({
  data,
  svgRef,
}: {
  data: NightCardData;
  svgRef: (el: SVGSVGElement | null) => void;
}) {
  const { people, messages, line, dateLabel, nextLabel } = data;
  const quoteRows = splitQuote(line, 16);
  const QUOTE_LINE = 36;

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 600 800"
      role="img"
      aria-label={`今日提灯 ${people} 人。${line} ${nextLabel}`}
      className="block h-full w-full"
    >
      <defs>
        <radialGradient id="nc-ticket-bg" cx="50%" cy="30%" r="80%">
          <stop offset="0" stopColor="#16303A" />
          <stop offset="1" stopColor={BG} />
        </radialGradient>
      </defs>

      <rect width="600" height="800" fill="url(#nc-ticket-bg)" />
      {/* 背景细斜线：像票面的防伪底纹，压得很淡 */}
      <g stroke="#8FE3CF" strokeOpacity="0.05">
        {Array.from({ length: 14 }).map((_, i) => (
          <line key={i} x1={-200 + i * 70} y1="800" x2={80 + i * 70} y2="0" />
        ))}
      </g>

      {/* 票根 */}
      <rect x="52" y="84" width="496" height="632" rx="20" fill={CREAM} />
      <rect
        x="60"
        y="92"
        width="480"
        height="616"
        rx="14"
        fill="none"
        stroke="#C9B79A"
        strokeOpacity="0.55"
      />

      {/* 撕口：两个背景色圆点在票根两侧，加上一道虚线 */}
      <line
        x1="70"
        y1="404"
        x2="530"
        y2="404"
        stroke="#B9A583"
        strokeOpacity="0.85"
        strokeDasharray="6 7"
      />
      <circle cx="52" cy="404" r="15" fill={BG} />
      <circle cx="548" cy="404" r="15" fill={BG} />

      {/* 上半张 */}
      <text x="82" y="130" fontFamily={MONO} fontSize="10.5" letterSpacing="3" fill={INK_MUTED}>
        FIREFLY · NIGHT LINE
      </text>
      <text x="518" y="130" textAnchor="end" fontFamily={SERIF} fontSize="16" fill={INK_MUTED}>
        归林号
      </text>
      <line x1="82" y1="150" x2="518" y2="150" stroke="#C9B79A" strokeOpacity="0.7" />

      <text x="82" y="182" fontFamily={SANS} fontSize="12" letterSpacing="3" fill={INK_MUTED}>
        今日提灯
      </text>
      <text x="518" y="182" textAnchor="end" fontFamily={MONO} fontSize="11.5" fill={INK_MUTED}>
        {dateLabel}
      </text>

      <text x="82" y="298" fontFamily={SERIF} fontSize="128" fill={INK}>
        {people}
        <tspan fontFamily={SANS} fontSize="25" fill={INK_SOFT} dx="9" dy="-10">
          人
        </tspan>
      </text>
      <text x="84" y="342" fontFamily={SANS} fontSize="14.5" fill={INK_SOFT}>
        {summaryText(people, messages)}
      </text>

      {/* 下半张 */}
      <text x="82" y="448" fontFamily={SANS} fontSize="11" letterSpacing="3" fill={INK_MUTED}>
        今日热梗
      </text>
      {quoteRows.map((row, i) => (
        <text key={i} x="82" y={488 + i * QUOTE_LINE} fontFamily={SERIF} fontSize="26" fill="#2B343B">
          {row}
        </text>
      ))}

      {/* 票面区间：工位 → 家，纯装饰，把下半张的空白填住 */}
      <text x="82" y="592" fontFamily={MONO} fontSize="10.5" letterSpacing="2" fill={INK_MUTED}>
        工位
      </text>
      <line
        x1="122"
        y1="588"
        x2="474"
        y2="588"
        stroke={INK_MUTED}
        strokeOpacity="0.55"
        strokeDasharray="2 6"
      />
      <circle cx="122" cy="588" r="2.2" fill={INK_MUTED} opacity="0.7" />
      <circle cx="474" cy="588" r="2.2" fill={INK_MUTED} opacity="0.7" />
      <text x="518" y="592" textAnchor="end" fontFamily={MONO} fontSize="10.5" letterSpacing="2" fill={INK_MUTED}>
        家
      </text>

      <text x="82" y="640" fontFamily={SERIF} fontSize="28" fill={RUST}>
        {nextLabel}
      </text>
      <text x="82" y="672" fontFamily={MONO} fontSize="11.5" fill={INK_MUTED}>
        下班之后，各自归林
      </text>

      {/* 票面右下角的小印记 */}
      <g>
        <circle cx="498" cy="646" r="30" fill="none" stroke={RUST} strokeOpacity="0.5" />
        <circle cx="498" cy="646" r="24" fill="none" stroke={RUST} strokeOpacity="0.28" />
        <text
          x="498"
          y="651"
          textAnchor="middle"
          fontFamily={SERIF}
          fontSize="12"
          fill={RUST}
          opacity="0.85"
        >
          归林
        </text>
      </g>

      {/* 页脚 */}
      <text
        x="300"
        y="752"
        textAnchor="middle"
        fontFamily={SANS}
        fontSize="11.5"
        letterSpacing="3"
        fill="#7FA9A0"
        opacity="0.7"
      >
        萤火虫 · 限时提灯
      </text>
    </svg>
  );
}
