import {
  ViewerError,
  describeError,
  type BootResult,
  type LoadedDocument
} from "./contracts.ts";
import {
  createFileSource,
  createTextSource,
  pickPlainTextFile,
  utf8ByteLength
} from "./source.ts";

type Phase = "boot" | "idle" | "loading" | "ready" | "error";
type RendererModule = typeof import("./render.ts");

const config = window.__APP_CONFIG__;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

const content = document.getElementById("content") as HTMLElement;
const picker = document.getElementById("picker") as HTMLElement;
const toc = document.getElementById("toc") as HTMLElement;
const tocNav = document.getElementById("toc-nav") as HTMLElement;
const fileInput = document.getElementById("file-input") as HTMLInputElement;
const pickButton = document.getElementById("pick-button") as HTMLButtonElement;
const pasteShortcut = document.getElementById("paste-shortcut");

const bootState = window.__mdViewer;

let phase: Phase = bootState.phase;
let loadToken = 0;
let watchdog = 0;
let lastRetry: (() => void) | null = null;
let rendererPromise: Promise<RendererModule> | null = null;

function setPhase(next: Phase): void {
  phase = next;
  bootState.phase = next;
}

function clearWatchdog(): void {
  if (!watchdog) return;
  window.clearTimeout(watchdog);
  watchdog = 0;
}

function armWatchdog(): void {
  clearWatchdog();
  watchdog = window.setTimeout(function () {
    if (phase !== "loading") return;
    showError(new ViewerError("timeout", {
      detail: "页面在 25 秒内没有完成渲染",
      retryable: true
    }));
  }, 25000);
}

function setStatus(text: string): void {
  content.hidden = false;
  picker.hidden = true;
  toc.hidden = true;
  content.textContent = "";
  const status = document.createElement("p");
  status.className = "md-status";
  status.textContent = text;
  content.appendChild(status);
}

function showPicker(): void {
  setPhase("idle");
  picker.hidden = false;
  content.hidden = true;
}

function showError(error: unknown): void {
  loadToken += 1;
  setPhase("error");
  clearWatchdog();

  const info = describeError(error, config.errorsVerbose);
  content.hidden = false;
  picker.hidden = true;
  toc.hidden = true;
  content.textContent = "";

  if (!config.errorsVerbose) {
    const status = document.createElement("p");
    status.className = "md-status";
    status.textContent = "文档加载失败";
    content.appendChild(status);
  } else {
    const box = document.createElement("div");
    box.className = "md-error";
    box.setAttribute("role", "alert");

    const title = document.createElement("p");
    title.className = "md-error-title";
    title.textContent = info.title;
    box.appendChild(title);

    if (info.detail) {
      const detail = document.createElement("p");
      detail.className = "md-error-detail";
      detail.textContent = info.detail;
      box.appendChild(detail);
    }

    if (info.hint) {
      const hint = document.createElement("p");
      hint.className = "md-error-hint";
      hint.textContent = info.hint;
      box.appendChild(hint);
    }

    if (info.retryable && lastRetry) {
      const retry = lastRetry;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "md-retry";
      button.textContent = "重试";
      button.addEventListener("click", function () { retry(); });
      box.appendChild(button);
    }

    content.appendChild(box);
  }

  console.error("[md-viewer]", error);
}

async function runLoad(
  pending: Promise<LoadedDocument>,
  token: number,
  statusText: string,
  retry: () => void
): Promise<void> {
  lastRetry = retry;
  setPhase("loading");
  setStatus(statusText);
  armWatchdog();

  try {
    const [{ renderDocument }, doc] = await Promise.all([
      loadRenderer(),
      pending
    ]);
    if (token !== loadToken) return;

    const empty = await renderDocument({
      text: doc.text,
      baseUrl: doc.baseUrl,
      content: content,
      toc: toc,
      tocNav: tocNav,
      fallbackTitle: doc.fallbackTitle
    });
    if (token !== loadToken) return;

    clearWatchdog();
    setPhase("ready");
    content.hidden = false;
    picker.hidden = true;
    if (empty) setStatus("文档为空");
  } catch (error) {
    if (token !== loadToken) return;
    showError(error);
  }
}

async function runUrl(pending: Promise<BootResult>, token: number): Promise<void> {
  const doc = pending.then(function (result): LoadedDocument {
    if ("error" in result) throw result.error;
    return { text: result.text, baseUrl: result.url };
  });
  await runLoad(doc, token, "正在加载文档…", retryUrl);
}

function retryUrl(): void {
  const token = ++loadToken;
  void runUrl(bootState.retry!(), token);
}

function handleFile(file: File): void {
  const token = ++loadToken;
  const source = createFileSource(file, { maxBytes: MAX_FILE_BYTES });
  void runLoad(source.load(), token, "正在读取文件…", function () { handleFile(file); });
}

function handleText(text: string): void {
  const token = ++loadToken;
  const source = createTextSource(text, { maxBytes: MAX_FILE_BYTES });
  void runLoad(source.load(), token, "正在解析内容…", function () { handleText(text); });
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target.tagName === "INPUT" || target.tagName === "TEXTAREA";
}

function extractClipboardFiles(data: DataTransfer): File[] {
  if (data.files && data.files.length > 0) {
    return Array.from(data.files);
  }
  if (data.items && data.items.length > 0) {
    const files: File[] = [];
    for (const item of Array.from(data.items)) {
      if (item.kind !== "file") continue;
      const file = item.getAsFile();
      if (file) files.push(file);
    }
    return files;
  }
  return [];
}

function loadRenderer(): Promise<RendererModule> {
  if (!rendererPromise) rendererPromise = import("./render.ts");
  return rendererPromise;
}

function bindPicker(): void {
  if (config.defaultDoc) return;

  if (pasteShortcut) {
    const isMac = /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent);
    pasteShortcut.textContent = isMac ? "⌘V" : "Ctrl+V";
  }

  pickButton.addEventListener("click", function () {
    fileInput.click();
  });

  fileInput.addEventListener("change", function () {
    const file = fileInput.files ? fileInput.files[0] : null;
    fileInput.value = "";
    if (file) handleFile(file);
  });

  function onDrop(event: DragEvent): void {
    event.preventDefault();
    picker.classList.remove("is-dragging");
    if (phase !== "idle") return;
    const file = event.dataTransfer && event.dataTransfer.files ? event.dataTransfer.files[0] : null;
    if (file) handleFile(file);
  }

  function onPaste(event: ClipboardEvent): void {
    if (phase !== "idle" || isEditableTarget(event.target)) return;
    const data = event.clipboardData;
    if (!data) return;

    const files = extractClipboardFiles(data);
    if (files.length > 0) {
      event.preventDefault();
      void (async function () {
        const file = await pickPlainTextFile(files, MAX_FILE_BYTES);
        if (phase !== "idle") return;
        if (!file) {
          console.info("[md-viewer] 剪贴板中的文件不是支持的纯文本文件或超出大小限制，已忽略");
          return;
        }
        handleFile(file);
      })();
      return;
    }

    const text = data.getData("text/plain");
    if (!text || !text.trim()) {
      console.info("[md-viewer] 剪贴板为空，已忽略粘贴");
      return;
    }
    if (utf8ByteLength(text) > MAX_FILE_BYTES) {
      console.warn("[md-viewer] 粘贴文本超过 10 MB 上限，已忽略");
      return;
    }

    event.preventDefault();
    handleText(text);
  }

  window.addEventListener("dragover", function (event) {
    event.preventDefault();
    if (phase === "idle") picker.classList.add("is-dragging");
  });
  window.addEventListener("dragleave", function () {
    picker.classList.remove("is-dragging");
  });
  window.addEventListener("drop", onDrop);
  window.addEventListener("paste", onPaste);
}

function init(): void {
  bindPicker();

  if (bootState.fetchPromise) {
    const token = ++loadToken;
    void runUrl(bootState.fetchPromise, token);
    return;
  }

  if (config.defaultDoc) return;

  showPicker();
}

init();
