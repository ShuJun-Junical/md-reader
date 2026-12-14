import {
  ViewerError,
  type LoadedDocument,
  type Source
} from "./contracts.ts";

export interface FileSourceOptions {
  maxBytes: number;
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
