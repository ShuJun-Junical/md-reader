import { test } from "node:test";
import assert from "node:assert/strict";
import { full as emojiFull } from "markdown-it-emoji";
import { analyze, buildMarkdown, extractTitle } from "../src/markdown.ts";
import { ViewerError, describeError } from "../src/contracts.ts";
import { createFileSource } from "../src/source.ts";

function need(text) {
  return analyze(text).need;
}

test("math: inline 与 block 均识别为 katex", () => {
  assert.equal(need("Euler $a^2+b^2=c^2$").katex, true);
  assert.equal(need("$$\na+b\n$$").katex, true);
});

test("math: 货币与转义美元不误判", () => {
  assert.equal(need("costs $5 and then $10 today").katex, false);
  assert.equal(need("literal \\$5 not math").katex, false);
});

test("math: 代码块里的 $ 不算公式", () => {
  assert.equal(need("```\nconst x = $a$\n```").katex, false);
  assert.equal(need("    indented $x$").katex, false);
});

test("emoji: 短码 / +1 / 纯数字短码识别", () => {
  assert.equal(need("hi :smile:").emoji, true);
  assert.equal(need("thumbs :+1:").emoji, true);
  assert.equal(need("score :100:").emoji, true);
});

test("emoji: 时间与 autolink 不误判", () => {
  assert.equal(need("meeting at 12:30:45").emoji, false);
  assert.equal(need("http://example.com/:smile:").emoji, false);
});

test("emoji: 代码块内短码不触发加载", () => {
  assert.equal(need("```\n:smile:\n```").emoji, false);
});

test("hljs: 只有带语言标注的围栏才需要", () => {
  assert.equal(need("```js\nconst x = 1\n```").hljs, true);
  assert.equal(need("```\nplain\n```").hljs, false);
  assert.equal(need("    indented code").hljs, false);
});

test("mermaid: 围栏语言为 mermaid", () => {
  assert.equal(need("```mermaid\ngraph TD;A-->B\n```").mermaid, true);
});

test("extractTitle 提取首个 h1 的纯文本", () => {
  const { tokens } = analyze("# Hello **World** `x`\n\nbody");
  assert.equal(extractTitle(tokens), "Hello World x");
});

test("extractTitle 无 h1 返回 null", () => {
  assert.equal(extractTitle(analyze("## sub\nbody").tokens), null);
});

test("always-on 插件：github alerts 正常渲染", () => {
  const html = buildMarkdown({}).render("> [!WARNING]\n> careful");
  assert.match(html, /markdown-alert-warning/);
});

test("always-on 插件：脚注 / 任务列表", () => {
  const html = buildMarkdown({}).render("- [x] done\n\ntext[^1]\n\n[^1]: note");
  assert.match(html, /task-list-item-checkbox/);
  assert.match(html, /footnote/);
});

test("按需 emoji：提供 libs.emoji 时替换短码", () => {
  const html = buildMarkdown({ emoji: emojiFull }).render("hi :smile:");
  assert.match(html, /😄/);
});

test("按需 emoji：未提供时保持原文", () => {
  const html = buildMarkdown({}).render("hi :smile:");
  assert.match(html, /:smile:/);
});

test("file source：读取本地文件并标记 baseUrl 为空", async () => {
  const file = new File(["# hello"], "hello.md", { type: "text/markdown" });
  const doc = await createFileSource(file, { maxBytes: 1024 }).load();
  assert.equal(doc.text, "# hello");
  assert.equal(doc.baseUrl, null);
  assert.equal(doc.fallbackTitle, "hello.md");
});

test("file source：超过大小限制时报 file-too-large", async () => {
  const file = new File(["0123456789"], "big.md", { type: "text/markdown" });
  await assert.rejects(
    () => createFileSource(file, { maxBytes: 4 }).load(),
    /file-too-large/
  );
});

test("describeError：详细 / 简短", () => {
  const error = new ViewerError("http", { status: 404, detail: "HTTP 404 Not Found" });
  const verbose = describeError(error, true);
  assert.equal(verbose.title, "服务器返回 HTTP 404");
  const terse = describeError(error, false);
  assert.equal(terse.title, "文档加载失败");
});
