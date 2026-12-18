# md-reader

纯前端 Markdown 阅读器。根路径选择本地文件，也支持 `?u=` 加载远程文档；文件只在浏览器内解析，不会上传。

## 使用

```bash
pnpm install
pnpm dev
pnpm build
```

- 根路径：选择、拖入 `.md` / `.markdown` / `.txt`，或使用快捷键粘贴纯文本文件 / 纯文本内容。
- 兼容预处理：内置 [Markdown 兼容预处理规则](docs/compat.md)，自动修复外部来源（如 AI 客户端复制）的常见非规范格式。
- 远程文档：`/?u=https://example.com/doc.md`，目标站点需要允许 CORS。
- 上限 10 MB，超时 20 秒。
- `example.md` 是完整测试文档，仅 dev server 可见，不进入构建产物。

## 配置

`.env` 提交在仓库里，直接改它就是改默认配置：

```dotenv
VITE_APP_TITLE="Markdown 阅读器"
VITE_APP_HOST_MODE=deny
VITE_APP_HOST_DOMAINS=
VITE_APP_DEFAULT_DOC=
VITE_APP_ERRORS_VERBOSE=true
```

- `VITE_APP_HOST_MODE`：`allow` / `deny`
- `VITE_APP_HOST_DOMAINS`：逗号分隔
- `VITE_APP_DEFAULT_DOC`：有值时根路径跳默认文档；留空则显示文件选择器
- `VITE_APP_OUT` 不再需要，输出目录用 CLI `--outDir`

临时覆盖用 `.env.local`，多环境覆盖用 `.env.mh`；两者都不进 git。

```bash
pnpm exec vite build --mode mh --outDir ../dist-company
```

Vite 自动加载 `.env`、`.env.local`、`.env.mh`，mode 文件覆盖 `.env`。配置直接由 Vite 替换进 `index.html` 的 `%VITE_APP_*%`，`vite.config.ts` 不处理 env。

## 开发

```bash
pnpm test
pnpm typecheck
```

测试使用 Node 原生 TypeScript 类型剥离，建议 Node >= 22.6。

## License

MIT
