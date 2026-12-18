import DOMPurify from "dompurify";
import {
  analyze,
  buildMarkdown,
  extractTitle,
  slugifyHeading,
  stripFrontmatter,
  type MarkdownLibs
} from "./markdown.ts";
import { observeMermaid, resetMermaid } from "./mermaid.ts";
import { normalizeMarkdown } from "./compat.ts";
import type { HeavyNeed, RenderOptions } from "./contracts.ts";

/* =========================================================================
 * 重量级依赖：只加载正文用得到的部分
 * ========================================================================= */

async function loadKatex(): Promise<MarkdownLibs["katex"]> {
  const [, mod] = await Promise.all([
    import("katex/dist/katex.min.css"),
    import("@mdit/plugin-katex")
  ]);
  return mod.katex;
}

async function loadHeavy(need: HeavyNeed): Promise<MarkdownLibs> {
  const libs: MarkdownLibs = {};
  const jobs: Array<Promise<void>> = [];

  if (need.emoji) {
    jobs.push(
      import("markdown-it-emoji")
        .then(function (mod) {
          libs.emoji = mod.full || mod.light;
        })
        .catch(function (error) {
          console.error("[md-viewer] emoji 加载失败，相关语法将降级显示：", error);
        })
    );
  }

  if (need.katex) {
    jobs.push(
      loadKatex()
        .then(function (plugin) {
          libs.katex = plugin;
        })
        .catch(function (error) {
          console.error("[md-viewer] katex 加载失败，相关语法将降级显示：", error);
        })
    );
  }

  if (need.hljs) {
    jobs.push(
      import("./highlight.ts")
        .then(function (mod) { return mod.loadHighlight(); })
        .then(function (hljs) { libs.hljs = hljs; })
        .catch(function (error) {
          console.error("[md-viewer] highlight 加载失败，相关语法将降级显示：", error);
        })
    );
  }

  // mermaid 不在此加载：按视口在 observeMermaid 中惰性加载。
  await Promise.all(jobs);
  return libs;
}

/* =========================================================================
 * 清洗
 * ========================================================================= */

function sanitizeHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true, svg: true, svgFilters: true, mathMl: true },
    FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form", "base", "link", "meta"],
    FORBID_ATTR: ["srcdoc", "formaction"],
    ADD_TAGS: ["input"],
    ADD_ATTR: ["checked", "disabled", "type", "start", "align", "colspan", "rowspan"],
    ALLOW_DATA_ATTR: true,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    RETURN_TRUSTED_TYPE: false
  }) as string;
}

/* =========================================================================
 * 渲染后的 DOM 处理
 * ========================================================================= */

function all<T extends Element>(root: ParentNode, selector: string): T[] {
  return Array.from(root.querySelectorAll<T>(selector));
}

function headingText(heading: HTMLElement): string {
  const clone = heading.cloneNode(true) as HTMLElement;
  clone.querySelectorAll(".heading-anchor").forEach(function (node) {
    node.remove();
  });
  return (clone.textContent || "").trim();
}

function restoreStrippedHeadingIds(root: HTMLElement): void {
  // DOMPurify 会移除与 document/window 内建属性同名的 id（如 links、images），
  // 这里补一个带前缀的安全 id，并改写指向旧 slug 的页内链接。
  const used = new Set<string>();
  all<HTMLElement>(root, "[id]").forEach(function (node) {
    used.add(node.id);
  });

  const remapped = new Map<string, string>();
  const seenSlugs = new Map<string, number>();
  all<HTMLElement>(root, "h1, h2, h3, h4, h5, h6").forEach(function (heading) {
    if (heading.id) return;
    const base = slugifyHeading(headingText(heading));
    // 与 markdown-it-anchor 的去重规则一致：第 1 个是 slug，其后依次 slug-1、slug-2…
    const dup = seenSlugs.get(base) || 0;
    seenSlugs.set(base, dup + 1);
    const originalId = dup === 0 ? base : base + "-" + dup;

    let id = "h-" + originalId;
    let index = 1;
    while (used.has(id)) {
      id = "h-" + originalId + "-" + index;
      index += 1;
    }
    used.add(id);
    heading.id = id;
    remapped.set(originalId.toLowerCase(), id);
  });

  if (!remapped.size) return;
  all<HTMLAnchorElement>(root, 'a[href^="#"]').forEach(function (anchor) {
    const raw = (anchor.getAttribute("href") || "").slice(1);
    let decoded = raw;
    try { decoded = decodeURIComponent(raw); } catch (error) { /* ignore */ }
    const next = remapped.get(decoded.toLowerCase());
    if (next) anchor.setAttribute("href", "#" + next);
  });
}

interface SrcsetItem {
  url: string;
  descriptor: string;
}

function parseSrcset(value: string | null): SrcsetItem[] {
  // 标准 srcset 以逗号分隔候选项，但 data: URI 自身含逗号，不能直接 split。
  const src = String(value == null ? "" : value);
  const result: SrcsetItem[] = [];
  const n = src.length;
  let i = 0;
  const isSpace = function (ch: string): boolean {
    return ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f";
  };

  while (i < n) {
    while (i < n && (isSpace(src[i]) || src[i] === ",")) i += 1;
    if (i >= n) break;

    const start = i;
    if (src.slice(i, i + 5).toLowerCase() === "data:") {
      while (i < n && !isSpace(src[i])) i += 1;
    } else {
      while (i < n && !isSpace(src[i]) && src[i] !== ",") i += 1;
    }
    const url = src.slice(start, i);

    while (i < n && isSpace(src[i])) i += 1;
    const descStart = i;
    while (i < n && src[i] !== ",") i += 1;
    const descriptor = src.slice(descStart, i).trim();

    if (url) result.push({ url: url, descriptor: descriptor });
  }
  return result;
}

const EXTERNAL_RE = /^(#|mailto:|tel:|data:|blob:|javascript:)/i;
const ABSOLUTE_RE = /^[a-z][a-z0-9+.-]*:/i;

function makeAbsoluteResolver(baseUrl: string | null): (value: string | null) => string | null {
  let base: URL | null = null;
  if (baseUrl) {
    try { base = new URL(baseUrl, location.href); }
    catch (error) { base = new URL(location.href); }
  }
  const page = new URL(location.href);

  return function absolute(value: string | null): string | null {
    const raw = String(value == null ? "" : value).trim();
    if (!raw || EXTERNAL_RE.test(raw)) return null;

    if (!base) {
      if (ABSOLUTE_RE.test(raw) || raw.startsWith("//")) {
        try { return new URL(raw, page).href; }
        catch (error) { return null; }
      }
      return null;
    }

    try { return new URL(raw, base).href; }
    catch (error) { return null; }
  };
}

function isRelative(value: string | null): boolean {
  const raw = String(value == null ? "" : value).trim();
  if (!raw || EXTERNAL_RE.test(raw) || ABSOLUTE_RE.test(raw) || raw.startsWith("//")) {
    return false;
  }
  return true;
}

function markUnresolved(node: Element, value: string | null): void {
  if (!isRelative(value)) return;
  node.setAttribute("data-md-unresolved", "true");
  node.setAttribute("title", "本地文件无法解析相对路径：" + value);
}

function rewriteUrls(root: HTMLElement, baseUrl: string | null): void {
  const absolute = makeAbsoluteResolver(baseUrl);

  all<HTMLElement>(root, "[href]").forEach(function (node) {
    const value = node.getAttribute("href");
    const next = absolute(value);
    if (next) node.setAttribute("href", next);
    else if (!baseUrl) markUnresolved(node, value);
    if (node.tagName !== "A") return;

    // 跨站外链在新标签页打开（同源、锚点、mailto/tel 等保持原样）。
    const href = node.getAttribute("href");
    if (!href || href.charAt(0) === "#") return;
    try {
      const target = new URL(href, location.href);
      if ((target.protocol === "http:" || target.protocol === "https:") && target.origin !== location.origin) {
        node.setAttribute("target", "_blank");
        node.setAttribute("rel", "noopener noreferrer");
      }
    } catch (error) { /* ignore */ }
  });

  all<HTMLElement>(root, "[src]").forEach(function (node) {
    const value = node.getAttribute("src");
    const next = absolute(value);
    if (next) node.setAttribute("src", next);
    else if (!baseUrl) markUnresolved(node, value);
  });

  all<HTMLElement>(root, "[poster]").forEach(function (node) {
    const value = node.getAttribute("poster");
    const next = absolute(value);
    if (next) node.setAttribute("poster", next);
    else if (!baseUrl) markUnresolved(node, value);
  });

  all<HTMLElement>(root, "[srcset]").forEach(function (node) {
    const value = node.getAttribute("srcset");
    const parsed = parseSrcset(value);
    if (!parsed.length) return;
    node.setAttribute("srcset", parsed.map(function (item) {
      const next = absolute(item.url) || item.url;
      if (!baseUrl && isRelative(item.url)) node.setAttribute("data-md-unresolved", "true");
      return item.descriptor ? next + " " + item.descriptor : next;
    }).join(", "));
  });
}

function fixTaskInputs(root: HTMLElement): void {
  // 只保留复选框；task-lists 已用 { enabled: false } 输出 disabled，无需重复设置。
  all<HTMLInputElement>(root, "input").forEach(function (input) {
    if (String(input.getAttribute("type") || "").toLowerCase() !== "checkbox") input.remove();
  });
}

function addCopyButtons(root: HTMLElement): void {
  all<HTMLElement>(root, "pre").forEach(function (pre) {
    if (pre.classList.contains("mermaid-source")) return;
    if (pre.parentElement && pre.parentElement.classList.contains("code-block")) return;

    const wrapper = document.createElement("div");
    wrapper.className = "code-block";
    if (pre.parentNode) pre.parentNode.insertBefore(wrapper, pre);
    wrapper.appendChild(pre);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "copy-code";
    button.textContent = "复制";
    button.setAttribute("aria-label", "复制代码");
    button.addEventListener("click", async function () {
      const code = pre.querySelector("code");
      const ok = await copyText(code ? code.textContent : pre.textContent);
      button.textContent = ok ? "已复制" : "复制失败";
      setTimeout(function () { button.textContent = "复制"; }, 1500);
    });
    wrapper.appendChild(button);
  });
}

async function copyText(text: string | null): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text || "");
      return true;
    }
  } catch (error) { /* fall through */ }

  try {
    const area = document.createElement("textarea");
    area.value = text || "";
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    area.style.top = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch (error) {
    return false;
  }
}

function scrollToHash(): void {
  if (!location.hash || location.hash.length < 2) return;
  let id = location.hash.slice(1);
  try { id = decodeURIComponent(id); } catch (error) { /* ignore */ }
  const target = document.getElementById(id) || document.getElementById("h-" + id);
  if (!target) return;
  requestAnimationFrame(function () {
    target.scrollIntoView({ block: "start" });
  });
}

/* =========================================================================
 * 目录
 * ========================================================================= */

let tocScrollHandler: (() => void) | null = null;
let tocScrollRaf = 0;

interface TocEntry {
  level: number;
  list?: HTMLUListElement;
  item?: HTMLLIElement;
}

function resetToc(toc: HTMLElement, tocNav: HTMLElement): void {
  if (tocScrollHandler) {
    window.removeEventListener("scroll", tocScrollHandler);
    window.removeEventListener("resize", tocScrollHandler);
    tocScrollHandler = null;
  }
  if (tocScrollRaf) {
    cancelAnimationFrame(tocScrollRaf);
    tocScrollRaf = 0;
  }
  tocNav.textContent = "";
  toc.hidden = true;
}

function buildToc(root: HTMLElement, toc: HTMLElement, tocNav: HTMLElement): void {
  // 全局规则：第一个 h1 作为全文大标题（进 document.title，不进目录），
  // 之后的 h1 以及全部 h2/h3 都进入目录。
  const firstH1 = root.querySelector<HTMLElement>("h1");
  const headings = all<HTMLElement>(root, "h1, h2, h3").filter(function (heading) {
    return Boolean(heading.id && heading !== firstH1);
  });

  if (headings.length < 2) return;

  const rootList = document.createElement("ul");
  const stack: TocEntry[] = [{ level: 0, list: rootList }];

  headings.forEach(function (heading) {
    const level = Number(heading.tagName.slice(1));
    while (stack.length > 1 && (stack[stack.length - 1].level || 0) >= level) stack.pop();

    const parent = stack[stack.length - 1];
    if (!parent.list) {
      parent.list = document.createElement("ul");
      parent.item?.appendChild(parent.list);
    }

    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = "#" + heading.id;
    link.textContent = headingText(heading);
    item.appendChild(link);
    parent.list.appendChild(item);

    stack.push({ level: level, item: item });
  });

  tocNav.appendChild(rootList);
  toc.hidden = false;

  const updateActive = function (): void {
    if (!headings.length) return;
    const marker = window.scrollY + 40;
    let active = headings[0];
    for (const heading of headings) {
      const top = heading.getBoundingClientRect().top + window.scrollY;
      if (top <= marker) active = heading;
      else break;
    }
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
      active = headings[headings.length - 1];
    }
    const activeId = active.id;
    all<HTMLAnchorElement>(tocNav, "a").forEach(function (link) {
      link.classList.toggle("is-active", link.getAttribute("href") === "#" + activeId);
    });
  };

  tocScrollHandler = function (): void {
    if (tocScrollRaf) return;
    tocScrollRaf = window.requestAnimationFrame(function () {
      tocScrollRaf = 0;
      updateActive();
    });
  };

  window.addEventListener("scroll", tocScrollHandler, { passive: true });
  window.addEventListener("resize", tocScrollHandler);
  updateActive();
}

/* =========================================================================
 * 对外渲染
 * ========================================================================= */

export async function renderDocument(options: RenderOptions): Promise<boolean> {
  const text = normalizeMarkdown(stripFrontmatter(options.text));
  const { need, tokens } = analyze(text);
  const libs = await loadHeavy(need);

  const started = performance.now();
  const md = buildMarkdown(libs);
  const rendered = md.render(text);
  const clean = sanitizeHtml(rendered);

  resetMermaid();
  resetToc(options.toc, options.tocNav);
  options.content.innerHTML = clean;

  // 后处理有隐式顺序依赖，请勿随意调换：
  // 1) 先补齐被 DOMPurify 去掉的标题 id；
  // 2) 再改写锚点 / 相对链接（依赖 id 与原始 href）；
  // 3) 目录依赖已带 id 的标题；
  // 4) 复制按钮要在 mermaid 把 <pre> 换成 SVG 之前处理；
  // 5) 滚动定位在布局稳定后执行；6) 最后才挂 mermaid 的视口监听。
  restoreStrippedHeadingIds(options.content);
  rewriteUrls(options.content, options.baseUrl);
  fixTaskInputs(options.content);
  buildToc(options.content, options.toc, options.tocNav);
  addCopyButtons(options.content);
  scrollToHash();
  if (need.mermaid) observeMermaid(options.content);

  const title = extractTitle(tokens) || options.fallbackTitle || null;
  if (title) document.title = title;

  console.info(
    "[md-viewer] 正文渲染: " + Math.round(performance.now() - started) + " ms"
  );

  return !options.content.children.length;
}
