// 极简 Markdown 渲染：只支持协议正文需要的那部分语法。
// 先整体转义 HTML，再做行内替换，因此不会把后台粘贴进来的标签当代码执行。

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
};

function escapeHtml(input: string): string {
  return input.replace(/[&<>"]/g, (c) => ESCAPES[c]);
}

/** 只放行 http(s)、mailto 与站内绝对路径，避免 javascript: 之类的链接 */
function safeUrl(url: string): string | null {
  const value = url.trim();
  if (/^(https?:\/\/|mailto:|\/)/i.test(value)) return value;
  return null;
}

function renderInline(text: string): string {
  let html = escapeHtml(text);
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  html = html.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label: string, url: string) => {
    const safe = safeUrl(url);
    if (!safe) return label;
    const external = /^https?:/i.test(safe);
    const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${safe}"${attrs}>${label}</a>`;
  });
  return html;
}

type ListItem = { indent: number; ordered: boolean; text: string };
type ListNode = { ordered: boolean; text: string; children: ListNode[] };

function buildListTree(items: ListItem[]): ListNode[] {
  const roots: ListNode[] = [];
  const stack: { indent: number; node: ListNode }[] = [];

  for (const item of items) {
    const node: ListNode = { ordered: item.ordered, text: item.text, children: [] };
    while (stack.length && item.indent < stack[stack.length - 1].indent) stack.pop();
    const parent = [...stack].reverse().find((entry) => entry.indent < item.indent);
    if (parent) parent.node.children.push(node);
    else roots.push(node);
    stack.push({ indent: item.indent, node });
  }
  return roots;
}

function renderListNodes(nodes: ListNode[]): string {
  if (nodes.length === 0) return '';
  // 同级列表用第一个节点的类型决定标签，其余按相同类型渲染（协议正文不会混排）
  const ordered = nodes[0].ordered;
  const tag = ordered ? 'ol' : 'ul';
  const body = nodes
    .map((node) => {
      const nested = renderListNodes(node.children);
      return `<li>${renderInline(node.text)}${nested}</li>`;
    })
    .join('');
  return `<${tag}>${body}</${tag}>`;
}

const HEADING_RE = /^(#{1,4})\s+(.+)$/;
const LIST_RE = /^(\s*)([-*]|\d+[.)])\s+(.+)$/;
const QUOTE_RE = /^>\s?(.*)$/;
const HR_RE = /^\s*(---+|\*\*\*+)\s*$/;

export function renderMarkdown(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let paragraph: string[] = [];
  let listItems: ListItem[] = [];
  let quoteLines: string[] = [];
  let headingIndex = 0;

  const flushParagraph = () => {
    if (!paragraph.length) return;
    out.push(`<p>${paragraph.map(renderInline).join('<br />')}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (!listItems.length) return;
    out.push(renderListNodes(buildListTree(listItems)));
    listItems = [];
  };
  const flushQuote = () => {
    if (!quoteLines.length) return;
    out.push(`<blockquote>${renderMarkdown(quoteLines.join('\n'))}</blockquote>`);
    quoteLines = [];
  };
  const flushAll = () => {
    flushParagraph();
    flushList();
    flushQuote();
  };

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');

    if (!line.trim()) {
      flushAll();
      continue;
    }

    if (HR_RE.test(line)) {
      flushAll();
      out.push('<hr />');
      continue;
    }

    const heading = line.match(HEADING_RE);
    if (heading) {
      flushAll();
      const level = Math.min(Math.max(heading[1].length, 2), 4); // # 与 ## 都落到 h2，### → h3
      headingIndex += 1;
      out.push(`<h${level} id="sec-${headingIndex}">${renderInline(heading[2].trim())}</h${level}>`);
      continue;
    }

    const quote = line.match(QUOTE_RE);
    if (quote) {
      flushParagraph();
      flushList();
      quoteLines.push(quote[1]);
      continue;
    }

    const list = line.match(LIST_RE);
    if (list) {
      flushParagraph();
      flushQuote();
      const ordered = /\d/.test(list[2]);
      const indent = Math.floor(list[1].replace(/\t/g, '  ').length / 2);
      listItems.push({ indent, ordered, text: list[3].trim() });
      continue;
    }

    flushList();
    flushQuote();
    paragraph.push(line.trim());
  }

  flushAll();
  return out.join('\n');
}

export type MarkdownHeading = { id: string; level: number; text: string };

/** 抽取标题做目录，id 与 renderMarkdown 生成的锚点保持一致 */
export function extractHeadings(markdown: string, maxLevel = 2): MarkdownHeading[] {
  const headings: MarkdownHeading[] = [];
  let index = 0;
  for (const raw of markdown.replace(/\r\n?/g, '\n').split('\n')) {
    const match = raw.trim().match(HEADING_RE);
    if (!match) continue;
    index += 1;
    const level = Math.min(Math.max(match[1].length, 2), 4);
    if (level > maxLevel) continue;
    headings.push({
      id: `sec-${index}`,
      level,
      text: match[2].replace(/[*`]/g, '').trim(),
    });
  }
  return headings;
}

/** 粗略的阅读时长：中文按每分钟 400 字计，最少 1 分钟 */
export function readingMinutes(markdown: string): number {
  const chars = markdown.replace(/[#>*`\-\s]/g, '').length;
  return Math.max(1, Math.round(chars / 400));
}
