import { test } from "node:test";
import assert from "node:assert/strict";
import { full as emojiFull } from "markdown-it-emoji";
import { analyze, buildMarkdown, extractTitle } from "../src/markdown.ts";
import { fixBrokenTableRows, normalizeMarkdown } from "../src/compat.ts";
import { ViewerError, describeError } from "../src/contracts.ts";
import {
  createFileSource,
  createTextSource,
  isPlainTextBytes,
  isPlainTextFile,
  pickPlainTextFile,
  utf8ByteLength
} from "../src/source.ts";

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

test("isPlainTextBytes：识别 UTF-8 文本并拒绝 NUL 与非法字节序列", () => {
  assert.equal(isPlainTextBytes(new Uint8Array(0)), true);
  assert.equal(isPlainTextBytes(new TextEncoder().encode("# 标题\n\n正文")), true);
  assert.equal(isPlainTextBytes(new Uint8Array([0x41, 0x00, 0x42])), false);
  assert.equal(isPlainTextBytes(new Uint8Array([0xff, 0xfe, 0x00])), false);
  assert.equal(isPlainTextBytes(new Uint8Array([0x80, 0x81])), false);
  // 3 字节中文字符 "中" (E4 B8 AD) 在截断边界被拆开时，stream: true 应视为合法文本
  assert.equal(isPlainTextBytes(new Uint8Array([0xe4, 0xb8])), true);
});

test("isPlainTextFile：自动区分纯文本文件与二进制文件", async () => {
  const mdEmptyMime = new File(["# Title\n\n内容"], "notes.md", { type: "" });
  const txtFile = new File(["plain text"], "readme.txt", { type: "text/plain" });
  const noExtText = new File(["hello world"], "README", { type: "" });
  const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "photo.png", { type: "image/png" });
  const pdfEmptyMime = new File(["%PDF-1.4"], "doc.pdf", { type: "" });
  const fakeMd = new File([new Uint8Array([0x89, 0x50, 0x00, 0x01])], "fake.md", { type: "" });

  assert.equal(await isPlainTextFile(mdEmptyMime), true);
  assert.equal(await isPlainTextFile(txtFile), true);
  assert.equal(await isPlainTextFile(noExtText), true);
  assert.equal(await isPlainTextFile(pngFile), false);
  assert.equal(await isPlainTextFile(pdfEmptyMime), false);
  assert.equal(await isPlainTextFile(fakeMd), false);
});

test("pickPlainTextFile：跳过二进制与超限文件，选择首个合法纯文本文件", async () => {
  const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "a.png", { type: "image/png" });
  const tooBig = new File(["1234567890"], "big.md", { type: "" });
  const valid = new File(["# ok"], "ok.md", { type: "" });

  const picked = await pickPlainTextFile([png, tooBig, valid], 8);
  assert.equal(picked, valid);

  const none = await pickPlainTextFile([png, tooBig], 8);
  assert.equal(none, null);
});

test("createTextSource：读取纯文本且无 fallbackTitle，按 UTF-8 字节校验上限", async () => {
  const doc = await createTextSource("# Hello", { maxBytes: 100 }).load();
  assert.equal(doc.text, "# Hello");
  assert.equal(doc.baseUrl, null);
  assert.equal(doc.fallbackTitle, undefined);

  assert.equal(utf8ByteLength("中文"), 6);
  await assert.rejects(
    () => createTextSource("中文", { maxBytes: 5 }).load(),
    /too-large/
  );
});

test("compat: 修复表格内 <br>\\n\\n<br> 断行并保留 <br><br>", () => {
  const dirty = [
    "| 玩法结构 | 代表案例 | 核心运作逻辑 | 主要拉动指标 |",
    "| --- | --- | --- | --- |",
    "| **纯线性收集进度条**<br>",
    "",
    "<br>*(Cascade / Milestone)* | *Royal Match*<br>",
    "",
    "<br>*Homescapes* | 零学习成本 | **单次在线时长** |",
    "| **独立副玩法清障营救**<br>",
    "",
    "<br>*(Dig / Expedition)* | *Gardenscapes*<br>",
    "",
    "<br>*Royal Match* | 独立场景清障碍 | **中长留存** |",
    "| **连胜风险爬塔** | *Balloon Rise* | 失败重置进度 | **局内付费率** |",
    "| **好友合作共建** | *Pearls of Atlantis* | 组队共用进度条 | **社交促活** |"
  ].join("\n");

  const fixed = normalizeMarkdown(dirty);
  const html = buildMarkdown({}).render(fixed);

  assert.match(fixed, /\*\*纯线性收集进度条\*\*<br><br>\*\(Cascade \/ Milestone\)\*/);
  assert.match(html, /<table>/);
  const tbodyMatch = html.match(/<tbody>([\s\S]*?)<\/tbody>/);
  assert.ok(tbodyMatch);
  assert.equal((tbodyMatch[1].match(/<tr>/g) || []).length, 4);
});

test("compat: 表格单元格内纯裸换行合并时补 <br>", () => {
  const dirty = [
    "| 项目 | 备注 |",
    "| --- | --- |",
    "| 第一行",
    "第二行 | 正常内容 |"
  ].join("\n");

  const fixed = fixBrokenTableRows(dirty);
  assert.equal(
    fixed,
    "| 项目 | 备注 |\n| --- | --- |\n| 第一行<br>第二行 | 正常内容 |"
  );
  assert.match(buildMarkdown({}).render(fixed), /<table>/);
});

test("compat: 跳过围栏代码块内的表格文本", () => {
  const codeBlock = [
    "```markdown",
    "| A | B |",
    "| --- | --- |",
    "| 1<br>",
    "",
    "<br>2 | 3 |",
    "```"
  ].join("\n");

  assert.equal(fixBrokenTableRows(codeBlock), codeBlock);
});

test("compat: 无法凑齐列数时安全放弃合并，不吞并后续正文", () => {
  const broken = [
    "| A | B |",
    "| --- | --- |",
    "| 未闭合行",
    "",
    "# 后续标题",
    "正常段落"
  ].join("\n");

  assert.equal(fixBrokenTableRows(broken), broken);
});

test("compat: 行内代码与转义管道符不影响列数判断", () => {
  const valid = [
    "| 语法 | 说明 |",
    "| --- | --- |",
    "| `a | b` | a \\| b |"
  ].join("\n");

  assert.equal(fixBrokenTableRows(valid), valid);
});

test("compat: 支持按需关闭 brokenTableRows 规则", () => {
  const dirty = "| A | B |\n| --- | --- |\n| 1<br>\n\n<br>2 | 3 |";
  assert.equal(normalizeMarkdown(dirty, { brokenTableRows: false }), dirty);
});
