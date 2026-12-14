export type HostMode = "allow" | "deny";

export interface AppConfig {
  hostMode: HostMode;
  hostDomains: string[];
  defaultDoc: string | null;
  errorsVerbose: boolean;
}

export interface HeavyNeed {
  emoji: boolean;
  katex: boolean;
  hljs: boolean;
  mermaid: boolean;
}

export interface LoadedDocument {
  text: string;
  baseUrl: string | null;
  fallbackTitle?: string;
}

export interface Source {
  load(): Promise<LoadedDocument>;
}

export type BootResult =
  | { text: string; url: string }
  | { error: unknown };

export interface RenderOptions {
  text: string;
  baseUrl: string | null;
  content: HTMLElement;
  toc: HTMLElement;
  tocNav: HTMLElement;
  fallbackTitle?: string;
}

export type ErrorCode =
  | "invalid-url"
  | "invalid-protocol"
  | "blocked-host"
  | "http"
  | "timeout"
  | "too-large"
  | "network"
  | "file-too-large"
  | "file-read"
  | "unknown";

export interface ViewerErrorOptions {
  detail?: string;
  status?: number;
  url?: string;
  retryable?: boolean;
  cause?: unknown;
}

export class ViewerError extends Error {
  readonly code: ErrorCode;
  readonly detail?: string;
  readonly status?: number;
  readonly url?: string;
  readonly retryable: boolean;

  constructor(code: ErrorCode, options: ViewerErrorOptions = {}) {
    super(options.detail ? `${code}: ${options.detail}` : code, {
      cause: options.cause
    });
    this.name = "ViewerError";
    this.code = code;
    this.detail = options.detail;
    this.status = options.status;
    this.url = options.url;
    this.retryable = options.retryable ?? false;
  }
}

export function toViewerError(value: unknown): ViewerError {
  if (value instanceof ViewerError) return value;

  // 早期内联脚本只能创建普通 Error，用 kind 携带错误码。
  if (value && typeof value === "object" && "kind" in value) {
    const raw = value as {
      kind?: unknown;
      detail?: unknown;
      status?: unknown;
      url?: unknown;
      retryable?: unknown;
    };
    if (typeof raw.kind === "string") {
      return new ViewerError(raw.kind as ErrorCode, {
        detail: typeof raw.detail === "string" ? raw.detail : undefined,
        status: typeof raw.status === "number" ? raw.status : undefined,
        url: typeof raw.url === "string" ? raw.url : undefined,
        retryable: raw.retryable === true,
        cause: value
      });
    }
  }

  if (value instanceof Error && value.name === "AbortError") {
    return new ViewerError("timeout", {
      detail: "请求被中止",
      retryable: true,
      cause: value
    });
  }

  if (value instanceof TypeError) {
    return new ViewerError("network", {
      detail: value.message,
      retryable: true,
      cause: value
    });
  }

  return new ViewerError("unknown", {
    detail: value instanceof Error ? value.message : String(value),
    cause: value
  });
}

export interface ErrorDescription {
  title: string;
  detail?: string;
  hint?: string;
  retryable: boolean;
}

export function describeError(value: unknown, verbose: boolean): ErrorDescription {
  const error = toViewerError(value);
  const full = describeFull(error);

  if (!verbose) {
    return { title: "文档加载失败", retryable: full.retryable };
  }
  return full;
}

function describeFull(error: ViewerError): ErrorDescription {
  switch (error.code) {
    case "invalid-url":
      return {
        title: "文档地址不合法",
        detail: error.detail,
        retryable: false
      };
    case "invalid-protocol":
      return {
        title: "仅支持 http/https 文档地址",
        detail: error.detail,
        retryable: false
      };
    case "blocked-host":
      return {
        title: "该域名被禁止加载",
        detail: error.detail,
        hint: "检查当前构建的域名策略",
        retryable: false
      };
    case "http":
      return {
        title: error.status ? `服务器返回 HTTP ${error.status}` : "服务器返回错误",
        detail: error.detail || error.url,
        retryable: Boolean(error.status && error.status >= 500)
      };
    case "timeout":
      return {
        title: "请求超时",
        detail: error.detail,
        hint: "目标站点可能响应过慢或网络不可达",
        retryable: true
      };
    case "too-large":
      return {
        title: "文档超过大小限制",
        detail: error.detail,
        retryable: false
      };
    case "network":
      return {
        title: "无法获取文档",
        detail: error.detail || error.url,
        hint: "可能是网络错误，或目标站点未允许跨域（CORS）",
        retryable: true
      };
    case "file-too-large":
      return {
        title: "文件超过大小限制",
        detail: error.detail,
        retryable: false
      };
    case "file-read":
      return {
        title: "读取文件失败",
        detail: error.detail,
        retryable: true
      };
    default:
      return {
        title: "文档加载失败",
        detail: error.detail,
        retryable: error.retryable
      };
  }
}
