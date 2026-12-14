declare module "markdown-it-footnote" {
  const plugin: (md: any) => void;
  export default plugin;
}

declare module "markdown-it-task-lists" {
  interface Options {
    enabled?: boolean;
    label?: boolean;
    labelAfter?: boolean;
  }
  const plugin: (md: any, options?: Options) => void;
  export default plugin;
}

declare module "markdown-it-deflist" {
  const plugin: (md: any) => void;
  export default plugin;
}

declare module "markdown-it-mark" {
  const plugin: (md: any) => void;
  export default plugin;
}

declare module "markdown-it-sub" {
  const plugin: (md: any) => void;
  export default plugin;
}

declare module "markdown-it-sup" {
  const plugin: (md: any) => void;
  export default plugin;
}

declare module "markdown-it-ins" {
  const plugin: (md: any) => void;
  export default plugin;
}

declare module "markdown-it-abbr" {
  const plugin: (md: any) => void;
  export default plugin;
}

declare module "markdown-it-emoji" {
  export const full: (md: any) => void;
  export const light: (md: any) => void;
  export const bare: (md: any) => void;
}

declare module "markdown-it-emoji/lib/data/shortcuts.mjs" {
  const shortcuts: Record<string, string[]>;
  export default shortcuts;
}

declare module "*?inline" {
  const css: string;
  export default css;
}

interface Window {
  __APP_CONFIG__: import("./contracts").AppConfig;
  __mdViewer: {
    phase: "boot" | "idle" | "loading" | "ready" | "error";
    fetchPromise: Promise<import("./contracts").BootResult> | null;
    retry?: () => Promise<import("./contracts").BootResult>;
  };
}
