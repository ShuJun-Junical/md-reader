import MarkdownIt from "markdown-it";
import type { Token } from "markdown-it";
import type { HLJSApi } from "highlight.js";
import footnote from "markdown-it-footnote";
import taskLists from "markdown-it-task-lists";
import anchor from "markdown-it-anchor";
import deflist from "markdown-it-deflist";
import mark from "markdown-it-mark";
import sub from "markdown-it-sub";
import sup from "markdown-it-sup";
import ins from "markdown-it-ins";
import abbr from "markdown-it-abbr";
import alerts from "markdown-it-github-alerts";
import { container } from "@mdit/plugin-container";
import { tex } from "@mdit/plugin-tex";
import emojiShortcuts from "markdown-it-emoji/lib/data/shortcuts.mjs";
import type { HeavyNeed } from "./contracts.ts";

type MarkdownItInstance = InstanceType<typeof MarkdownIt>;

export const ALERT_TITLES: Record<string, string> = {
  note: "注意",
  tip: "提示",
  important: "重要",
  warning: "警告",
  caution: "危险"
};

export interface MarkdownLibs {
  emoji?: (md: MarkdownItInstance) => void;
  katex?: (md: MarkdownItInstance, options?: { throwOnError?: boolean }) => void;
  hljs?: HLJSApi;
}

export function escapeHtml(value: unknown): string {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
    return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] || ch;
  });
}

export function slugifyHeading(text: unknown): string {
  return String(text == null ? "" : text)
    .trim()
    .toLowerCase()
    .replace(/<[^>]*>/g, "")
    .replace(/[\u2000-\u206F\u2E00-\u2E7F\\'!"#$%&()*+,./:;<=>?@[\]^`{|}~]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "") || "heading";
}

export function stripFrontmatter(input: unknown): string {
  return String(input == null ? "" : input)
    .replace(/^\uFEFF/, "")
    .replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "");
}

export function buildMarkdown(libs: MarkdownLibs = {}): MarkdownItInstance {
  const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: false,
    breaks: false,
    highlight: function (code: string, lang: string): string {
      const language = (lang || "").trim().toLowerCase();
      if (language === "mermaid") {
        return '<pre class="mermaid-source"><code class="language-mermaid">' + escapeHtml(code) + "</code></pre>";
      }
      const hljs = libs.hljs;
      if (hljs && language && hljs.getLanguage(language)) {
        try {
          return '<pre><code class="hljs language-' + escapeHtml(language) + '">' +
            hljs.highlight(code, { language: language, ignoreIllegals: true }).value +
            "</code></pre>";
        } catch (error) {
          /* fall through */
        }
      }
      return '<pre><code class="hljs' + (language ? " language-" + escapeHtml(language) : "") + '">' +
        escapeHtml(code) +
        "</code></pre>";
    }
  });

  // markdown-it 默认禁止 data:image/svg+xml；这里只对图片放行。
  // 同样的 data URI 出现在 <a> 上时会被 DOMPurify 移除。
  const defaultValidateLink = md.validateLink.bind(md);
  md.validateLink = function (url: string): boolean {
    const value = String(url == null ? "" : url).trim().toLowerCase();
    if (/^data:image\/svg\+xml(?:[;,]|$)/.test(value)) return true;
    return defaultValidateLink(url);
  };

  // 裸 `:::` 没有名字，默认 validate 不会命中，这里放行所有 `:::` 围栏，
  // 统一渲染成 GitHub 告警框的基础样式类 markdown-alert。
  md.use(container, {
    name: "markdown-alert",
    marker: ":",
    validate: () => true
  });
  md.use(footnote);
  md.use(taskLists, { enabled: false });
  md.use(deflist);
  md.use(mark);
  md.use(sub);
  md.use(sup);
  md.use(ins);
  md.use(abbr);

  md.use(anchor, {
    slugify: slugifyHeading,
    tabIndex: false,
    permalink: anchor.permalink.linkInsideHeader({
      class: "heading-anchor",
      symbol: "#",
      placement: "before",
      space: false,
      ariaHidden: true
    })
  });

  md.use(alerts, { titles: ALERT_TITLES });

  if (typeof libs.emoji === "function") md.use(libs.emoji);

  if (typeof libs.katex === "function") md.use(libs.katex, { throwOnError: false });

  return md;
}

/*
 * 按需加载分析器。
 *
 * 目标：在「取回 Markdown 之后、渲染之前」判断这篇文档到底用到了哪些重依赖，
 * 以便只加载需要的部分（emoji / katex / highlight.js / mermaid）。
 *
 * 判定尽量复用各插件自身的逻辑，而不是自己发明正则：
 *
 *  - 数学公式：@mdit/plugin-katex 只是渲染层，真正的分词在 @mdit/plugin-tex。
 *    这里直接在探测实例上启用 tex（传入空 render，不引入 katex），
 *    解析后只要出现 math_inline / math_block token，就说明存在公式。
 *
 *  - 代码高亮：读 fence token 的 info（语言标注）即可，纯 AST 判断。
 *
 *  - Mermaid：fence info 首词为 mermaid。
 *
 *  - Emoji：沿用 markdown-it-emoji 的字符集与 shortcuts 原表做形状匹配；
 *    命中后仍由真正的 markdown-it-emoji 在渲染时做精确裁决。
 */

const mathDetector = new MarkdownIt({ html: true, linkify: true });
mathDetector.use(tex, { render: () => "" });

const EMOJI_NAME_RE = /:([a-z0-9_+\-]+):/gi;
const NUMERIC_EMOJI = new Set(["100", "1234"]);

const SHORTCUT_LITERALS: string[] = [...new Set(Object.values(emojiShortcuts).flat())].sort(
  (a, b) => b.length - a.length
);
const SHORTCUT_RE = SHORTCUT_LITERALS.length
  ? new RegExp(SHORTCUT_LITERALS.map(escapeRegExp).join("|"))
  : null;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasEmoji(text: string): boolean {
  if (SHORTCUT_RE && SHORTCUT_RE.test(text)) return true;
  EMOJI_NAME_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = EMOJI_NAME_RE.exec(text)) !== null) {
    const name = match[1];
    if (/^\d+$/.test(name) && !NUMERIC_EMOJI.has(name)) continue;
    return true;
  }
  return false;
}

function walk(tokens: Token[], visit: (token: Token) => void): void {
  for (const token of tokens) {
    visit(token);
    if (token.children) walk(token.children, visit);
  }
}

export function analyze(text: string): { need: HeavyNeed; tokens: Token[] } {
  const tokens = mathDetector.parse(text, {});
  const need: HeavyNeed = { emoji: false, katex: false, hljs: false, mermaid: false };

  walk(tokens, (token) => {
    if (token.type === "math_inline" || token.type === "math_block") need.katex = true;
  });

  for (const token of tokens) {
    if (token.type === "fence") {
      const language = (token.info || "").trim().split(/\s+/)[0].toLowerCase();
      if (language === "mermaid") need.mermaid = true;
      else if (language) need.hljs = true;
      continue;
    }
    if (token.type !== "inline") continue;

    // 与 markdown-it-emoji 一致：只扫描 text 子节点，且跳过 autolink 内部。
    let autolinkLevel = 0;
    for (const child of token.children || []) {
      if (child.type === "link_open" || child.type === "link_close") {
        if (child.info === "auto") autolinkLevel -= child.nesting;
        continue;
      }
      if (child.type === "text" && autolinkLevel === 0 && !need.emoji) {
        if (hasEmoji(child.content)) need.emoji = true;
      }
    }
  }

  return { need, tokens };
}

export function extractTitle(tokens: Token[]): string | null {
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.type !== "heading_open" || token.tag !== "h1") continue;
    const inline = tokens[i + 1];
    if (!inline || !inline.children) return null;
    const text = inline.children
      .filter((child) => child.type === "text" || child.type === "code_inline")
      .map((child) => child.content)
      .join("")
      .trim();
    return text || null;
  }
  return null;
}
