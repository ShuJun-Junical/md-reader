export interface CompatOptions {
  brokenTableRows?: boolean;
}

export const DEFAULT_COMPAT_OPTIONS: Required<CompatOptions> = {
  brokenTableRows: true
};

const MAX_CONTINUATION_LINES = 20;
const FENCE_RE = /^[ ]{0,3}(`{3,}|~{3,})/;
const ATX_HEADING_RE = /^[ ]{0,3}#{1,6}(?:\s|$)/;
const HR_RE = /^[ ]{0,3}(?:[-*_][ \t]*){3,}$/;
const BLOCKQUOTE_RE = /^[ ]{0,3}>/;
const LIST_ITEM_RE = /^[ ]{0,3}(?:[-*+]|\d+[.)])\s+/;
const DELIMITER_CELL_RE = /^\s*:?-{1,}:?\s*$/;

interface TableRowInfo {
  cells: number;
  pipeCount: number;
  hasLeadingPipe: boolean;
  hasTrailingPipe: boolean;
  cellTexts: string[];
}

function splitRowCells(line: string): { cells: string[]; pipeIndices: number[] } {
  const pipeIndices: number[] = [];
  let inCodeTickLen = 0;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];

    if (ch === "\\" && inCodeTickLen === 0) {
      i += 1;
      continue;
    }

    if (ch === "`") {
      let run = 1;
      while (i + run < line.length && line[i + run] === "`") run += 1;
      if (inCodeTickLen === 0) {
        inCodeTickLen = run;
      } else if (inCodeTickLen === run) {
        inCodeTickLen = 0;
      }
      i += run - 1;
      continue;
    }

    if (ch === "|" && inCodeTickLen === 0) {
      pipeIndices.push(i);
    }
  }

  const cells: string[] = [];
  let start = 0;
  for (const idx of pipeIndices) {
    cells.push(line.slice(start, idx));
    start = idx + 1;
  }
  cells.push(line.slice(start));

  return { cells, pipeIndices };
}

function inspectTableRow(line: string): TableRowInfo {
  const trimmed = line.trim();
  const { cells, pipeIndices } = splitRowCells(trimmed);
  const pipeCount = pipeIndices.length;
  const hasLeadingPipe = pipeCount > 0 && trimmed.startsWith("|");
  const hasTrailingPipe = pipeCount > 0 && trimmed.endsWith("|") && !trimmed.endsWith("\\|");

  let start = hasLeadingPipe ? 1 : 0;
  let end = hasTrailingPipe ? cells.length - 1 : cells.length;
  if (end < start) end = start;
  const cellTexts = cells.slice(start, end);

  return {
    cells: pipeCount > 0 ? cellTexts.length : 0,
    pipeCount,
    hasLeadingPipe,
    hasTrailingPipe,
    cellTexts
  };
}

function isDelimiterRow(line: string, expectedCols: number): boolean {
  if (expectedCols <= 0) return false;
  const info = inspectTableRow(line);
  if (info.pipeCount === 0 || info.cells !== expectedCols) return false;
  return info.cellTexts.every(function (cell) {
    return DELIMITER_CELL_RE.test(cell);
  });
}

function isBlockBoundary(line: string): boolean {
  return (
    FENCE_RE.test(line) ||
    ATX_HEADING_RE.test(line) ||
    HR_RE.test(line) ||
    BLOCKQUOTE_RE.test(line) ||
    LIST_ITEM_RE.test(line)
  );
}

function endsWithUnescapedPipe(text: string): boolean {
  return text.endsWith("|") && !text.endsWith("\\|");
}

function joinCellFragment(prev: string, next: string): string {
  const left = prev.replace(/[ \t]+$/, "");
  const right = next.replace(/^[ \t]+/, "");
  if (!left) return right;
  if (!right) return left;

  if (/<br\s*\/?>$/i.test(left) || /^<br\s*\/?>/i.test(right)) {
    return left + right;
  }
  if (endsWithUnescapedPipe(left)) {
    return left + " " + right;
  }
  return left + "<br>" + right;
}

function isRowComplete(info: TableRowInfo, expectedCols: number, headerHasTrailingPipe: boolean): boolean {
  if (info.cells < expectedCols) return false;
  if (info.hasLeadingPipe && headerHasTrailingPipe && !info.hasTrailingPipe) return false;
  return true;
}

/**
 * 修复 GFM 表格数据行内因硬换行或空行（如 `<br>\n\n<br>`）导致的断行问题。
 * 跳过围栏代码块，仅在合法表头+分隔行之后的表格上下文中按列数合并续行。
 */
export function fixBrokenTableRows(text: string): string {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];

  let fenceChar = "";
  let fenceLen = 0;
  let inTable = false;
  let expectedCols = 0;
  let headerHasTrailingPipe = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    // 1. 围栏代码块内部原样透传
    if (fenceChar) {
      out.push(line);
      const closeMatch = line.match(FENCE_RE);
      if (closeMatch && closeMatch[1][0] === fenceChar && closeMatch[1].length >= fenceLen) {
        const rest = line.slice(closeMatch[0].length).trim();
        if (!rest) {
          fenceChar = "";
          fenceLen = 0;
        }
      }
      continue;
    }

    const fenceMatch = line.match(FENCE_RE);
    if (fenceMatch) {
      inTable = false;
      fenceChar = fenceMatch[1][0];
      fenceLen = fenceMatch[1].length;
      out.push(line);
      continue;
    }

    // 2. 表格上下文内
    if (inTable) {
      if (!line.trim() || isBlockBoundary(line)) {
        inTable = false;
        out.push(line);
        continue;
      }

      const rowInfo = inspectTableRow(line);
      if (isRowComplete(rowInfo, expectedCols, headerHasTrailingPipe)) {
        out.push(line);
        continue;
      }

      // 尝试向后合并被拆断的续行
      let merged = line;
      let mergedInfo = rowInfo;
      let sawBlank = false;
      let committed = false;
      let consumedEnd = i;

      for (let j = i + 1; j < lines.length && j - i <= MAX_CONTINUATION_LINES; j += 1) {
        const candidate = lines[j];
        if (!candidate.trim()) {
          sawBlank = true;
          continue;
        }
        if (isBlockBoundary(candidate)) break;
        if (sawBlank && candidate.trimStart().startsWith("|") && mergedInfo.hasTrailingPipe) {
          break;
        }

        merged = joinCellFragment(merged, candidate);
        mergedInfo = inspectTableRow(merged);
        consumedEnd = j;

        if (isRowComplete(mergedInfo, expectedCols, headerHasTrailingPipe)) {
          committed = true;
          break;
        }
      }

      if (committed) {
        out.push(merged);
        i = consumedEnd;
        continue;
      }

      // 无法凑齐合法表格行时安全回退，退出表格状态以免吞并后续正文
      inTable = false;
      out.push(line);
      continue;
    }

    // 3. 检测是否进入新的 GFM 表格（表头行 + 分隔行）
    if (i + 1 < lines.length) {
      const headerInfo = inspectTableRow(line);
      if (headerInfo.pipeCount > 0 && isDelimiterRow(lines[i + 1], headerInfo.cells)) {
        inTable = true;
        expectedCols = headerInfo.cells;
        headerHasTrailingPipe = headerInfo.hasTrailingPipe;
        out.push(line);
        out.push(lines[i + 1]);
        i += 1;
        continue;
      }
    }

    out.push(line);
  }

  return out.join("\n");
}

/**
 * 对外部来源的非规范 Markdown 进行按需兼容预处理。
 */
export function normalizeMarkdown(text: string, options: CompatOptions = {}): string {
  const opts = { ...DEFAULT_COMPAT_OPTIONS, ...options };
  let result = text;

  if (opts.brokenTableRows) {
    result = fixBrokenTableRows(result);
  }

  return result;
}
