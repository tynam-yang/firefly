'use client';

import { useRef, useState } from 'react';
import { Download } from 'lucide-react';

type Props = {
  people: number;
  messages: number;
  line: string;
  dateLabel: string;
  nextLabel: string;
};

const ACCENT = '#F2C14E';
const TEXT = '#E8EFE8';
const MUTED = '#9FB3A6';
const SERIF =
  '"Songti SC", "Noto Serif CJK SC", "Source Han Serif SC", "Source Han Serif CN", "SimSun", Georgia, serif';
const SANS =
  '"PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Microsoft YaHei", "Helvetica Neue", sans-serif';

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

/** 按行数均分，避免最后一行只剩一两个字；标点不落在行首 */
function splitQuote(text: string, max = 15): string[] {
  const chars = Array.from(text);
  if (chars.length === 0) return [''];

  const rowCount = Math.ceil(chars.length / max);
  const perRow = Math.ceil(chars.length / rowCount);
  const rows: string[] = [];
  for (let i = 0; i < chars.length; i += perRow) {
    rows.push(chars.slice(i, i + perRow).join(''));
  }

  const punctuation = '，。、！？；：」』…';
  for (let i = 1; i < rows.length; i++) {
    if (!punctuation.includes(rows[i][0])) continue;
    const prev = rows[i - 1];
    rows[i] = prev.slice(-1) + rows[i];
    rows[i - 1] = prev.slice(0, -1);
  }
  return rows;
}

export default function NightCard({ people, messages, line, dateLabel, nextLabel }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [saving, setSaving] = useState(false);
  const [tip, setTip] = useState('');
  const tipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const quoteRows = splitQuote(line);
  const numberText = String(people);
  // 行高比字号多留 12px，行距拉开后小字才不会挤在一起
  const QUOTE_LINE = 40;
  const quoteBarHeight = QUOTE_LINE * (quoteRows.length - 1) + 36;

  function showTip(text: string) {
    setTip(text);
    if (tipTimer.current) clearTimeout(tipTimer.current);
    tipTimer.current = setTimeout(() => setTip(''), 3200);
  }

  async function saveCard() {
    if (saving || !svgRef.current) return;
    setSaving(true);
    try {
      const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('width', '1200');
      clone.setAttribute('height', '1600');

      const source = new XMLSerializer().serializeToString(clone);
      const url = URL.createObjectURL(
        new Blob([source], { type: 'image/svg+xml;charset=utf-8' }),
      );

      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('svg render failed'));
        img.src = url;
      });

      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 1600;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas unavailable');
      ctx.drawImage(img, 0, 0, 1200, 1600);
      URL.revokeObjectURL(url);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png'),
      );
      if (!blob) throw new Error('png failed');

      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = '萤火虫-今日提灯.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 2000);
      showTip('已保存，去群里分享吧');
    } catch {
      showTip('保存失败，直接截图也可以');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="w-[min(88vw,342px)] sm:w-[392px] lg:w-[min(460px,56vh)]">
      <div className="ff-night-card relative overflow-hidden rounded-[26px] ring-1 ring-white/12 shadow-[0_28px_70px_-36px_rgba(0,0,0,0.9)]">
        <svg
          ref={svgRef}
          viewBox="0 0 600 800"
          role="img"
          aria-label={`今日提灯 ${people} 人。${line} ${nextLabel}`}
          className="block h-auto w-full"
        >
          <defs>
            <linearGradient id="nc-bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#0A1511" />
              <stop offset="0.55" stopColor="#0E1D16" />
              <stop offset="1" stopColor="#12271C" />
            </linearGradient>
            <radialGradient id="nc-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor={ACCENT} stopOpacity="0.2" />
              <stop offset="1" stopColor={ACCENT} stopOpacity="0" />
            </radialGradient>
          </defs>

          <rect width="600" height="800" fill="url(#nc-bg)" />
          <ellipse cx="300" cy="196" rx="286" ry="220" fill="url(#nc-glow)" />
          <circle cx="300" cy="196" r="150" fill="none" stroke={ACCENT} strokeOpacity="0.055" />
          <circle cx="300" cy="196" r="212" fill="none" stroke={ACCENT} strokeOpacity="0.035" />

          {/* 萤火 */}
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
            {numberText}
            {/* 单位跟随数字实际宽度，避免三位数时出现过大的空隙 */}
            <tspan fontFamily={SANS} fontSize="23" fill={TEXT} fillOpacity="0.62" dx="9" dy="-6">
              人
            </tspan>
          </text>
          <text x="50" y="306" fontFamily={SANS} fontSize="16.5" fill={MUTED}>
            {people === 0
              ? '今天林子里很安静，明天再来点亮。'
              : messages > 0
                ? `今天有 ${messages} 条消息，热闹过一阵。`
                : `今天有 ${people} 个人来过。`}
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
            <text
              key={i}
              x="70"
              y={428 + i * QUOTE_LINE}
              fontFamily={SERIF}
              fontSize="28"
              fill={TEXT}
            >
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
            下班之后，各自归林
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
            萤火虫 · 限时提灯
          </text>
        </svg>

        {/* 悬停才浮现：不占版面，卡片本身就是主角 */}
        <div className="ff-night-card__hover">
          <button
            type="button"
            onClick={saveCard}
            disabled={saving}
            className="ff-btn ff-btn--quiet gap-1.5 px-4 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            {saving ? '正在生成…' : '保存卡片'}
          </button>
        </div>
      </div>

      {/* 触屏没有 hover，按钮常驻在卡片下方 */}
      <div className="ff-night-card__fallback">
        <button
          type="button"
          onClick={saveCard}
          disabled={saving}
          className="ff-btn ff-btn--quiet gap-1.5 px-4"
        >
          <Download className="h-3.5 w-3.5" />
          {saving ? '正在生成…' : '保存卡片'}
        </button>
      </div>

      <p
        aria-live="polite"
        className="ff-night-card__tip mt-2.5 h-5 text-center text-xs leading-5 text-ash"
      >
        {tip}
      </p>
    </div>
  );
}
