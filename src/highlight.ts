import hljs from "highlight.js/lib/core";
import type { HLJSApi, LanguageFn } from "highlight.js";

import bash from "highlight.js/lib/languages/bash";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import csharp from "highlight.js/lib/languages/csharp";
import css from "highlight.js/lib/languages/css";
import diff from "highlight.js/lib/languages/diff";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import go from "highlight.js/lib/languages/go";
import ini from "highlight.js/lib/languages/ini";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import kotlin from "highlight.js/lib/languages/kotlin";
import less from "highlight.js/lib/languages/less";
import lua from "highlight.js/lib/languages/lua";
import markdown from "highlight.js/lib/languages/markdown";
import nginx from "highlight.js/lib/languages/nginx";
import objectivec from "highlight.js/lib/languages/objectivec";
import perl from "highlight.js/lib/languages/perl";
import php from "highlight.js/lib/languages/php";
import plaintext from "highlight.js/lib/languages/plaintext";
import python from "highlight.js/lib/languages/python";
import ruby from "highlight.js/lib/languages/ruby";
import rust from "highlight.js/lib/languages/rust";
import scss from "highlight.js/lib/languages/scss";
import shell from "highlight.js/lib/languages/shell";
import sql from "highlight.js/lib/languages/sql";
import swift from "highlight.js/lib/languages/swift";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";

import githubLight from "highlight.js/styles/github.css?inline";
import githubDark from "highlight.js/styles/github-dark.css?inline";

// 每种语言单独一行：要彻底不引入某个语言，注释掉下面数组里对应的一行即可
// （对应的 import 会变成未使用，打包时被 tree-shake 掉）。
const LANGUAGES: Array<[string, LanguageFn]> = [
  ["bash", bash],
  ["c", c],
  ["cpp", cpp],
  ["csharp", csharp],
  ["css", css],
  ["diff", diff],
  ["dockerfile", dockerfile],
  ["go", go],
  ["ini", ini],
  ["java", java],
  ["javascript", javascript],
  ["json", json],
  ["kotlin", kotlin],
  ["less", less],
  ["lua", lua],
  ["markdown", markdown],
  ["nginx", nginx],
  ["objectivec", objectivec],
  ["perl", perl],
  ["php", php],
  ["plaintext", plaintext],
  ["python", python],
  ["ruby", ruby],
  ["rust", rust],
  ["scss", scss],
  ["shell", shell],
  ["sql", sql],
  ["swift", swift],
  ["typescript", typescript],
  ["xml", xml],
  ["yaml", yaml]
];

let loaded: Promise<HLJSApi> | null = null;

function injectTheme(): void {
  if (document.getElementById("hljs-theme-light")) return;
  const light = document.createElement("style");
  light.id = "hljs-theme-light";
  light.textContent = githubLight;
  const dark = document.createElement("style");
  dark.id = "hljs-theme-dark";
  dark.media = "(prefers-color-scheme: dark)";
  dark.textContent = githubDark;
  document.head.appendChild(light);
  document.head.appendChild(dark);
}

export function loadHighlight(): Promise<HLJSApi> {
  if (loaded) return loaded;
  loaded = (async function () {
    for (const [name, language] of LANGUAGES) {
      if (language) hljs.registerLanguage(name, language);
    }
    // highlight.js 的 objectivec 只带 mm/objc/obj-c 等别名，不含文档常用的 objective-c。
    hljs.registerAliases("objective-c", { languageName: "objectivec" });
    injectTheme();
    return hljs;
  })();
  return loaded;
}
