import {
  ViewerError,
  describeError,
  type BootResult,
  type LoadedDocument
} from "./contracts.ts";
import { createFileSource } from "./source.ts";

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

function loadRenderer(): Promise<RendererModule> {
  if (!rendererPromise) rendererPromise = import("./render.ts");
  return rendererPromise;
}

function bindPicker(): void {
  if (config.defaultDoc) return;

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
    const file = event.dataTransfer && event.dataTransfer.files ? event.dataTransfer.files[0] : null;
    if (file) handleFile(file);
  }

  window.addEventListener("dragover", function (event) {
    event.preventDefault();
    picker.classList.add("is-dragging");
  });
  window.addEventListener("dragleave", function () {
    picker.classList.remove("is-dragging");
  });
  window.addEventListener("drop", onDrop);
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
