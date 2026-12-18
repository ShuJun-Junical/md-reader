import binaryExtensions from "binary-extensions";
import {
  ViewerError,
  type LoadedDocument,
  type Source
} from "./contracts.ts";

export interface FileSourceOptions {
  maxBytes: number;
}

const SNIFF_BYTES = 8192;

const BINARY_MIME_PREFIXES = [
  "image/",
  "audio/",
  "video/",
  "font/"
];

const BINARY_EXTENSIONS = new Set(binaryExtensions);

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function isPlainTextBytes(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return true;
  for (let i = 0; i < bytes.length; i += 1) {
    if (bytes[i] === 0x00) return false;
  }
  try {
    // stream: true 避免在嗅探截断边界恰好切分多字节 UTF-8 字符时误报失败。
    new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: true });
    return true;
  } catch {
    return false;
  }
}

function isBinaryMime(mime: string): boolean {
  if (!mime) return false;
  const lower = mime.toLowerCase().split(";")[0].trim();
  if (!lower) return false;
  return BINARY_MIME_PREFIXES.some(function (prefix) { return lower.startsWith(prefix); });
}

function hasBinaryExtension(name: string): boolean {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return false;
  const ext = name.slice(dot + 1).toLowerCase();
  return BINARY_EXTENSIONS.has(ext);
}

export async function isPlainTextFile(file: File): Promise<boolean> {
  if (isBinaryMime(file.type)) return false;
  if (hasBinaryExtension(file.name)) return false;

  try {
    const buffer = await file.slice(0, SNIFF_BYTES).arrayBuffer();
    return isPlainTextBytes(new Uint8Array(buffer));
  } catch {
    return false;
  }
}

export async function pickPlainTextFile(files: Iterable<File>, maxBytes: number): Promise<File | null> {
  for (const file of files) {
    if (file.size > maxBytes) {
      console.warn("[md-viewer] 忽略超过大小限制的粘贴文件:", file.name);
      continue;
    }
    if (await isPlainTextFile(file)) return file;
  }
  return null;
}

export function createTextSource(text: string, options: FileSourceOptions): Source {
  return {
    async load(): Promise<LoadedDocument> {
      const size = utf8ByteLength(text);
      if (size > options.maxBytes) {
        throw new ViewerError("too-large", {
          detail:
            "内容为 " + formatBytes(size) +
            "，上限为 " + formatBytes(options.maxBytes)
        });
      }
      return {
        text,
        baseUrl: null
      };
    }
  };
}

export function createFileSource(file: File, options: FileSourceOptions): Source {
  return {
    async load(): Promise<LoadedDocument> {
      if (file.size > options.maxBytes) {
        throw new ViewerError("file-too-large", {
          detail:
            "文件为 " + formatBytes(file.size) +
            "，上限为 " + formatBytes(options.maxBytes)
        });
      }

      try {
        const text = await file.text();
        return {
          text,
          baseUrl: null,
          fallbackTitle: file.name
        };
      } catch (error) {
        throw new ViewerError("file-read", {
          detail: error instanceof Error ? error.message : String(error),
          retryable: true,
          cause: error
        });
      }
    }
  };
}

function formatBytes(value: number): string {
  if (value >= 1024 * 1024) return (value / (1024 * 1024)).toFixed(1) + " MB";
  if (value >= 1024) return Math.round(value / 1024) + " KB";
  return value + " B";
}
