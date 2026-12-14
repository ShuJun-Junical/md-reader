import type { Mermaid } from "mermaid";

let mermaidLib: Mermaid | null = null;
let mermaidSeq = 0;
let renderQueue: Promise<void> = Promise.resolve();
let observer: IntersectionObserver | null = null;

function mermaidTheme(): "dark" | "default" {
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "default";
}

async function ensureMermaid(): Promise<Mermaid> {
  if (mermaidLib) return mermaidLib;
  const mod = await import("mermaid");
  mermaidLib = mod.default;
  mermaidLib.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: mermaidTheme(),
    fontFamily: "inherit"
  });
  return mermaidLib;
}

/*
 * 视口加载：mermaid 是纯 DOM 增强（把源码 <pre> 换成 SVG），
 * 不需要在渲染时存在，所以等图表滚动到视口附近再加载 120KB+ 的库并渲染。
 * 串行排队，避免并发 mermaid.render 互相干扰。
 */
function renderBlock(pre: HTMLElement): Promise<void> {
  renderQueue = renderQueue.then(async function () {
    let mermaid: Mermaid;
    try {
      mermaid = await ensureMermaid();
    } catch (error) {
      console.error("[md-viewer] Mermaid 加载失败，保留源码：", error);
      return;
    }

    try {
      const source = pre.textContent || "";
      const result = await mermaid.render(
        "mermaid-" + (++mermaidSeq) + "-" + Date.now().toString(36),
        source
      );
      const wrapper = document.createElement("div");
      wrapper.className = "mermaid-wrap";
      wrapper.innerHTML = result.svg;
      pre.replaceWith(wrapper);
      if (typeof result.bindFunctions === "function") result.bindFunctions(wrapper);
    } catch (error) {
      console.error("[md-viewer] Mermaid 渲染失败，保留源码：", error);
    }
  });
  return renderQueue;
}

export function resetMermaid(): void {
  if (!observer) return;
  observer.disconnect();
  observer = null;
}

export function observeMermaid(root: ParentNode): void {
  resetMermaid();
  const blocks = Array.from(root.querySelectorAll<HTMLElement>("pre.mermaid-source"));
  if (!blocks.length) return;

  if (!("IntersectionObserver" in window)) {
    blocks.forEach(function (block) { void renderBlock(block); });
    return;
  }

  observer = new IntersectionObserver(function (entries) {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer?.unobserve(entry.target);
      void renderBlock(entry.target as HTMLElement);
    }
  }, { rootMargin: "300px 0px" });

  blocks.forEach(function (block) { observer?.observe(block); });
}
