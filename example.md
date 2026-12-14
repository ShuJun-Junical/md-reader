---
title: Markdown 渲染能力测试
description: 用于验证前端 Markdown 渲染器对 GFM 与常用扩展语法的支持
author: md-reader
date: 2026-12-09
---

# Markdown 渲染能力测试

> 用途：把本文件放到 OSS 后，通过 `?u=<本文件 URL>` 加载，逐项检查渲染结果。
>
> 说明：标注为“扩展”的语法依赖对应插件；未启用插件时会显示为原始文本，这是预期行为。

## 预期能力清单

- [x] 标题（ATX / Setext）
- [x] 强调、加粗、删除线、行内代码
- [x] 链接、引用式链接、自动链接、相对链接
- [x] 图片（远程 / data URI / 相对路径）
- [x] 有序、无序、嵌套、宽松列表
- [x] 任务列表
- [x] 引用与嵌套引用
- [x] GitHub Alerts
- [x] `:::` 围栏容器（扩展）
- [x] 围栏代码块、语法高亮、缩进代码块
- [x] GFM 表格与对齐
- [x] 分隔线
- [x] 脚注
- [x] 定义列表（扩展）
- [x] 原生 HTML（details / kbd / mark / table）
- [x] 转义字符与 HTML 实体
- [x] 换行规则
- [x] Emoji
- [x] 数学公式（KaTeX，扩展）
- [x] Mermaid 图（扩展）
- [x] 锚点跳转
- [x] XSS 清洗
- [x] 长内容与移动端换行

## Headings

# H1 一级标题

## H2 二级标题

### H3 三级标题

#### H4 四级标题

##### H5 五级标题

###### H6 六级标题

Setext 风格一级标题
===================

Setext 风格二级标题
-------------------

## Text Formatting

**粗体**、*斜体*、***粗斜体***、~~删除线~~、`行内代码`

==高亮标记==（markdown-it-mark 扩展）

H~2~O（下标，markdown-it-sub 扩展）

x^2^ + y^2^ = z^2（上标，markdown-it-sup 扩展）

++插入文本++（markdown-it-ins 扩展）

**粗体中的 *斜体* 嵌套**，以及 ***同时加粗和斜体***

## Links

[行内链接](https://example.com)

[带标题的链接](https://example.com "Example 标题")

[引用式链接][ref-link]

[相对链接](./another-page.md)（应解析为相对于 Markdown 文件所在目录）

[锚点链接](#code)

[邮件链接](mailto:test@example.com)

自动链接：<https://example.com>

裸链接：https://www.example.com 以及 www.example.com

邮箱自动链接：<test@example.com>

[ref-link]: https://example.com/reference "引用式标题"

## Images

![内联 SVG 测试图](data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzNjAiIGhlaWdodD0iMTIwIj48cmVjdCB3aWR0aD0iMTAwJSIgaGVpZ2h0PSIxMDAlIiByeD0iMTIiIGZpbGw9IiNlZWY0ZmYiLz48dGV4dCB4PSIyNCIgeT0iNTAiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjIwIiBmaWxsPSIjMWY0ZmQ4Ij5NYXJrZG93biBSZW5kZXIgT0s8L3RleHQ+PHRleHQgeD0iMjQiIHk9IjgyIiBmb250LWZhbWlseT0ic2Fucy1zZXJpZiIgZm9udC1zaXplPSIxNCIgZmlsbD0iIzU1NiI+aW5saW5lIFNWRyB2aWEgZGF0YSBVUkk8L3RleHQ+PC9zdmc+)

![远程图片（需要网络）](https://placehold.co/600x200/eeeeee/333333?text=Remote+Image "远程图片标题")

![相对路径图片（OSS 上不存在时会 404，用于验证基准 URL 解析）](./images/logo.png)

## Lists

- 无序列表项 1
- 无序列表项 2
  - 嵌套项 2.1
  - 嵌套项 2.2
    - 更深层 2.2.1
- 无序列表项 3

1. 有序列表项 1
2. 有序列表项 2
   1. 嵌套有序 2.1
   2. 嵌套有序 2.2
3. 有序列表项 3

3. 从 3 开始的有序列表
4. 第二项
5. 第三项

1) 使用右括号的有序列表
2) 第二项

- 宽松列表项（与下一项之间有空行）

- 第二项

- 第三项

## Task Lists

- [x] 已完成任务
- [ ] 未完成任务
- [x] 带 **格式** 的任务
  - [ ] 嵌套任务
  - [x] 嵌套已完成任务

## Blockquotes

> 普通引用
>
> 第二段引用

> 一级引用
> > 二级引用
> > > 三级引用

> 引用中的列表：
>
> - 项目 A
> - 项目 B
>
> 引用中的行内代码：`inline code`

## GitHub Alerts

> [!NOTE]
> 有用的补充信息。

> [!TIP]
> 实用建议。

> [!IMPORTANT]
> 重要信息。

> [!WARNING]
> 警告信息。

> [!CAUTION]
> 危险操作提示。

> [!NOTE]
> 多行内容：
>
> - 列表项
> - **加粗文本**
>
> ```js
> console.log("alert code");
> ```

## `:::` 围栏容器

:::
裸 `:::` 没有名字，渲染为 GitHub 告警框的基础样式（`markdown-alert`）。

- 支持普通 Markdown
- 可以包含 **加粗**、[链接](https://example.com) 和行内代码 `inline code`
:::

::: warning
带名字的 `:::` 目前同样按基础告警框渲染，不映射到具体告警颜色。
:::

## Code

行内代码：`const x = 1;`

包含反引号的代码：`` `backtick` ``

```js
function greet(name) {
  console.log(`Hello, ${name}!`);
}

greet("Markdown");
```

```python
def fib(n):
    a, b = 0, 1
    for _ in range(n):
        a, b = b, a + b
    return a

print(fib(10))
```

```objective-c
#import <Foundation/Foundation.h>

@interface Person : NSObject
@property (nonatomic, copy) NSString *name;
- (void)greet;
@end

@implementation Person
- (void)greet {
    NSLog(@"Hello, %@", self.name);
}
@end
```

```json
{
  "name": "md-test",
  "gfm": true,
  "features": ["tables", "task-lists", "autolinks"],
  "nested": { "ok": true }
}
```

```bash
curl -i -H "Origin: https://viewer.example.com" \
  "https://bucket.oss-cn-hangzhou.aliyuncs.com/md-test.md"
```

```diff
- 旧内容
+ 新内容
```

```text
纯文本代码块，不做语法高亮。
< > & " ' 等特殊字符应原样显示。
```

```unknownlang
未知语言应回退为普通代码块。
```

缩进代码块：

    <div>缩进代码块中的 HTML 标签应被转义显示</div>
    console.log("indented code");

嵌套围栏（外层四个反引号）：

````markdown
```js
console.log("嵌套代码块");
```
````

## Tables

| 左对齐 | 居中 | 右对齐 | 默认 |
| :----- | :--: | -----: | ---- |
| A      | B    |      C | D    |
| 长文本 | 中文 | 123.45 | `code` |
| **粗体** | *斜体* | ~~删除~~ | [链接](https://example.com) |

| 命令 | 说明 |
| ---- | ---- |
| `a \| b` | 单元格内转义竖线 |
| `x` | 行内代码 |

| 空单元格 | 值 |
| --- | --- |
|  | 有 |

## Horizontal Rules

上面是段落。

---

上面是段落。

***

上面是段落。

___

## Footnotes

这是一个脚注引用[^1]，这是另一个更长的脚注[^longnote]。

[^1]: 简单的脚注内容。

[^longnote]: 这是多段脚注的第一段。

    这是多段脚注的第二段，需要四个空格缩进。

    还可以包含列表：

    - 项目一
    - 项目二

## Definition Lists

Markdown
: 一种轻量级标记语言。

HTML
: 超文本标记语言。

    定义可以包含多个段落。

## HTML

<details>
<summary>点击展开原生 HTML details</summary>

这里是 details 内部内容。注意：多数 Markdown 解析器默认不解析 HTML 块内部的 Markdown。

</details>

行内 HTML：<kbd>Ctrl</kbd> + <kbd>C</kbd>、<mark>高亮</mark>、<sub>下标</sub>、<sup>上标</sup>、<span style="color:#c00">红色文字</span>。

第一行<br>第二行（原生 br 换行）

<!-- 这是一个 HTML 注释，不应显示在页面上 -->

<table>
  <thead>
    <tr><th>原生 HTML 表格</th><th>值</th></tr>
  </thead>
  <tbody>
    <tr><td>A</td><td>1</td></tr>
    <tr><td>B</td><td>2</td></tr>
  </tbody>
</table>

## Escapes & Entities

转义字符：\*不是斜体\*、\_不是下划线\_、\# 不是标题、\[不是链接\]。

HTML 实体：&copy; &amp; &lt; &gt; &quot; &#128512; &nbsp;（不间断空格）。

数学符号：&plusmn; &times; &divide; &ne; &le; &ge; &infin;

## Line Breaks

这是第一行（行尾两个空格）  
这是第二行，应紧接上一行显示。

这是第一行（行尾反斜杠）\
这是第二行。

这是普通换行
这一行在 CommonMark 中应合并到上一段。

## Emoji

短代码（markdown-it-emoji 扩展）：:smile: :rocket: :tada: :+1: :heart: :warning: :bug: :sparkles:

直接字符：😀 🚀 🎉 👍 ❤️ ⚠️ 🐛 ✨

### 🚀 Emoji 标题

## Math (KaTeX)

行内公式：$E = mc^2$

块级公式：

$$
\int_{0}^{\infty} e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$

多行公式：

$$
\begin{aligned}
a^2 + b^2 &= c^2 \\
\nabla \cdot \mathbf{E} &= \frac{\rho}{\varepsilon_0}
\end{aligned}
$$

## Mermaid

```mermaid
flowchart TD
    A[开始] --> B{条件判断}
    B -->|是| C[执行操作]
    B -->|否| D[结束]
    C --> D
```

## Anchor & Navigation

### Anchor Target

[跳转到 Code 区块](#code)

[跳转到 Tables](#tables)

[跳转到 Anchor Target](#anchor-target)

## Security Test

以下载荷只放在代码块中，避免在预览器里真的执行：

```html
<script>alert('xss')</script>
<img src="x" onerror="alert('xss')">
<a href="javascript:alert('xss')">恶意链接</a>
<iframe src="https://example.com"></iframe>
```

渲染器应做到：

- 代码块内容按文本转义显示；
- 若 Markdown 中直接写入上述 HTML，应被 DOMPurify 等库清洗；
- `javascript:` 链接、`onerror` 等事件属性、`iframe` 应被移除。

## Long Content

这是一个较长的中文段落，用于验证排版、行高、自动换行与阅读宽度控制。中文排版需要合适的行高和字间距，长段落不应出现横向滚动条，也不应让页面宽度发生跳动。下面继续填充内容以形成足够长的段落：Markdown 是一种轻量级标记语言，它允许人们使用易读易写的纯文本格式编写文档，然后转换成有效的 HTML 文档。它由 John Gruber 于 2004 年创建，如今已被广泛用于 README、技术文档、博客和知识库。

超长 URL：https://example.com/a/very/long/path/that/should/wrap/or/scroll/without/breaking/the/layout?query=1234567890&another=abcdefghijklmnopqrstuvwxyz

超长单词：AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA

## Final Checklist

| 检查项 | 预期结果 |
| --- | --- |
| 标题层级 | H1–H6 字号/间距逐级递减 |
| 表格 | 三线表样式，列对齐生效 |
| 代码高亮 | JS/Python/Objective-C/JSON/Bash/Diff 有配色 |
| 任务列表 | 复选框只读显示 |
| 脚注 | 底部出现脚注区并可回跳 |
| Alerts | 五种提示框有不同颜色/图标 |
| ::: 容器 | 标记不显示，内容渲染进告警框样式 |
| 图片 | data URI 与远程图片可见；相对图片 404 |
| 锚点 | 点击后滚动到对应标题 |
| 安全 | 代码块中的脚本不执行 |
| 移动端 | 表格可横向滚动，长 URL 不撑破页面 |
