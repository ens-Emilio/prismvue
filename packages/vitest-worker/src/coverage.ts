import type { TestCoverageSummary } from '@prismvue/shared';

// ---------------------------------------------------------------------------
// F108 — Code Instrumentation & Line/Branch Coverage Engine
// ---------------------------------------------------------------------------

export interface BranchPoint {
  id: number;
  line: number;
  type: 'if' | 'ternary' | 'logical' | 'switch';
  arms: number;
}

export interface InstrumentedFile {
  filePath: string;
  originalCode: string;
  instrumentedCode: string;
  executableLines: number[];
  branchPoints: BranchPoint[];
  functions: Array<{ name: string; line: number }>;
}

export interface BranchCoverageDetail {
  id: number;
  line: number;
  type: BranchPoint['type'];
  armsCovered: number;
  armsTotal: number;
  armHits: Record<number, number>;
}

export interface GutterCoverageDecoration {
  line: number;
  status: 'covered' | 'uncovered' | 'partial';
  hits: number;
}

export interface FileCoverageDetail {
  file: string;
  lines: { covered: number; total: number; pct: number };
  branches: { covered: number; total: number; pct: number; details: BranchCoverageDetail[] };
  functions: { covered: number; total: number; pct: number };
  statements: { covered: number; total: number; pct: number };
  coveredLines: number[];
  uncoveredLines: number[];
  lineHits: Record<number, number>;
  gutterDecorations: GutterCoverageDecoration[];
}

export interface CoverageReport extends TestCoverageSummary {
  fileMap: Record<string, FileCoverageDetail>;
}

export interface CoverageHits {
  lines: Record<string, Record<number, number>>;
  branches: Record<string, Record<number, Record<number, number>>>;
  functions: Record<string, Record<number, number>>;
}

export interface CoverageCollector {
  hitLine: (file: string, line: number) => void;
  hitBranch: (file: string, branchId: number, arm: number) => void;
  hitFunction: (file: string, line: number) => void;
  getHits: () => CoverageHits;
  reset: () => void;
}

export function createCoverageCollector(): CoverageCollector {
  const hits: CoverageHits = {
    lines: {},
    branches: {},
    functions: {},
  };

  return {
    hitLine(file: string, line: number): void {
      const fileLines = (hits.lines[file] ??= {});
      fileLines[line] = (fileLines[line] ?? 0) + 1;
    },
    hitBranch(file: string, branchId: number, arm: number): void {
      const fileBranches = (hits.branches[file] ??= {});
      const branchArms = (fileBranches[branchId] ??= {});
      branchArms[arm] = (branchArms[arm] ?? 0) + 1;
    },
    hitFunction(file: string, line: number): void {
      const fileFns = (hits.functions[file] ??= {});
      fileFns[line] = (fileFns[line] ?? 0) + 1;
    },
    getHits(): CoverageHits {
      return {
        lines: Object.fromEntries(
          Object.entries(hits.lines).map(([f, m]) => [f, { ...m }])
        ),
        branches: Object.fromEntries(
          Object.entries(hits.branches).map(([f, b]) => [
            f,
            Object.fromEntries(Object.entries(b).map(([id, arms]) => [id, { ...arms }])),
          ])
        ),
        functions: Object.fromEntries(
          Object.entries(hits.functions).map(([f, m]) => [f, { ...m }])
        ),
      };
    },
    reset(): void {
      hits.lines = {};
      hits.branches = {};
      hits.functions = {};
    },
  };
}

function isExecutableSourceLine(trimmed: string, inBlockComment: boolean): boolean {
  if (inBlockComment) return false;
  if (!trimmed) return false;
  if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*') || trimmed.startsWith('*/')) {
    return false;
  }
  if (/^[{}()[\];,]+$/.test(trimmed)) return false;
  if (/^(import\s|export\s+type\s|interface\s|type\s+\w+\s*=)/.test(trimmed)) return false;
  if (/^(else\s*\{?$|try\s*\{?$|finally\s*\{?$|catch\s*(\([^)]*\))?\s*\{?$)/.test(trimmed)) {
    return false;
  }
  return true;
}

function extractScriptFromVueSfc(code: string): { script: string; lineOffset: number } | null {
  const match = /<script\b[^>]*>([\s\S]*?)<\/script>/i.exec(code);
  if (!match || match[1] === undefined) return null;
  const before = code.slice(0, match.index);
  const lineOffset = before.split('\n').length - 1;
  return { script: match[1], lineOffset };
}

/**
 * Instruments JavaScript/TypeScript/Vue `<script>` source code to track line,
 * branch, and function execution counts in `__PRISMVUE_COV__`.
 */
export function instrumentCodeForCoverage(filePath: string, code: string): InstrumentedFile {
  const vueScript = filePath.endsWith('.vue') ? extractScriptFromVueSfc(code) : null;
  const sourceToAnalyze = vueScript ? vueScript.script : code;
  const lineOffset = vueScript ? vueScript.lineOffset : 0;

  const lines = sourceToAnalyze.split('\n');
  const executableLines: number[] = [];
  const branchPoints: BranchPoint[] = [];
  const functions: Array<{ name: string; line: number }> = [];
  const outputLines: string[] = [];

  let inBlockComment = false;
  let nextBranchId = 1;
  const escapedPath = JSON.stringify(filePath);

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i] ?? '';
    const trimmed = rawLine.trim();
    const lineNum = i + 1 + lineOffset;

    if (inBlockComment) {
      outputLines.push(rawLine);
      if (trimmed.includes('*/')) {
        inBlockComment = false;
      }
      continue;
    }

    if (trimmed.startsWith('/*') && !trimmed.includes('*/')) {
      inBlockComment = true;
      outputLines.push(rawLine);
      continue;
    }

    // Detect function declarations / arrow functions
    const fnMatch =
      /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/.exec(trimmed) ??
      /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/.exec(trimmed);
    if (fnMatch && fnMatch[1]) {
      functions.push({ name: fnMatch[1], line: lineNum });
    }

    // Detect branch points on this line
    let lineBranchProbe = '';
    if (/^\s*(?:else\s+)?if\s*\((.+)\)\s*\{?/.test(rawLine)) {
      const branchId = nextBranchId++;
      branchPoints.push({ id: branchId, line: lineNum, type: 'if', arms: 2 });
      lineBranchProbe = `__PRISMVUE_COV__?.hitBranch(${escapedPath}, ${branchId}, 0); `;
    } else if (/^case\s+.+:/.test(trimmed) || /^default\s*:/.test(trimmed)) {
      const branchId = nextBranchId++;
      branchPoints.push({ id: branchId, line: lineNum, type: 'switch', arms: 1 });
      lineBranchProbe = `__PRISMVUE_COV__?.hitBranch(${escapedPath}, ${branchId}, 0); `;
    } else if (/[^?]\?[^?.].*:/.test(trimmed) && !trimmed.includes('?:')) {
      const branchId = nextBranchId++;
      branchPoints.push({ id: branchId, line: lineNum, type: 'ternary', arms: 2 });
    } else if (/(&&|\|\||\?\?)/.test(trimmed) && !trimmed.startsWith('//')) {
      const branchId = nextBranchId++;
      branchPoints.push({ id: branchId, line: lineNum, type: 'logical', arms: 2 });
    }

    if (isExecutableSourceLine(trimmed, false)) {
      executableLines.push(lineNum);
      const canPrependStatement =
        !trimmed.startsWith('export ') &&
        !trimmed.startsWith('case ') &&
        !trimmed.startsWith('default:') &&
        !trimmed.startsWith('return') &&
        !trimmed.startsWith('else') &&
        !trimmed.endsWith(',') &&
        !trimmed.startsWith('.') &&
        !trimmed.startsWith('?');

      if (canPrependStatement) {
        const fnHit = fnMatch ? `__PRISMVUE_COV__?.hitFunction(${escapedPath}, ${lineNum}); ` : '';
        outputLines.push(
          `__PRISMVUE_COV__?.hitLine(${escapedPath}, ${lineNum}); ${fnHit}${lineBranchProbe}${rawLine}`
        );
      } else {
        outputLines.push(rawLine);
      }
    } else {
      outputLines.push(rawLine);
    }
  }

  return {
    filePath,
    originalCode: code,
    instrumentedCode: outputLines.join('\n'),
    executableLines,
    branchPoints,
    functions,
  };
}

function toPct(covered: number, total: number): number {
  if (total === 0) return 100;
  return Number(((covered / total) * 100).toFixed(2));
}

/**
 * Computes line, branch, function, and statement coverage metrics from
 * instrumented files and collected execution hits, including per-line gutter
 * highlight decorations for the editor.
 */
export function computeCoverageReport(
  instrumentedFiles: InstrumentedFile[],
  hits: CoverageHits
): CoverageReport {
  let totalLines = 0;
  let coveredLinesCount = 0;
  let totalBranches = 0;
  let coveredBranchesCount = 0;
  let totalFunctions = 0;
  let coveredFunctionsCount = 0;

  const files: CoverageReport['files'] = [];
  const fileMap: Record<string, FileCoverageDetail> = {};

  for (const inst of instrumentedFiles) {
    const fileLineHits = hits.lines[inst.filePath] ?? {};
    const fileBranchHits = hits.branches[inst.filePath] ?? {};
    const fileFnHits = hits.functions[inst.filePath] ?? {};

    const coveredLines: number[] = [];
    const uncoveredLines: number[] = [];
    const normalizedLineHits: Record<number, number> = {};

    for (const line of inst.executableLines) {
      const count = fileLineHits[line] ?? 0;
      normalizedLineHits[line] = count;
      if (count > 0) {
        coveredLines.push(line);
      } else {
        uncoveredLines.push(line);
      }
    }

    const branchDetails: BranchCoverageDetail[] = [];
    let fileBranchesTotal = 0;
    let fileBranchesCovered = 0;

    for (const bp of inst.branchPoints) {
      const armHits = fileBranchHits[bp.id] ?? {};
      let armsCovered = 0;
      for (let arm = 0; arm < bp.arms; arm++) {
        if ((armHits[arm] ?? 0) > 0) {
          armsCovered++;
        }
      }
      // If line itself was hit and no explicit arm was recorded for a 1-arm or simple line, keep recorded arms
      fileBranchesTotal += bp.arms;
      fileBranchesCovered += armsCovered;
      branchDetails.push({
        id: bp.id,
        line: bp.line,
        type: bp.type,
        armsCovered,
        armsTotal: bp.arms,
        armHits: { ...armHits },
      });
    }

    let fileFnsCovered = 0;
    for (const fn of inst.functions) {
      if ((fileFnHits[fn.line] ?? 0) > 0 || (fileLineHits[fn.line] ?? 0) > 0) {
        fileFnsCovered++;
      }
    }

    const branchByLine = new Map<number, BranchCoverageDetail[]>();
    for (const detail of branchDetails) {
      const list = branchByLine.get(detail.line) ?? [];
      list.push(detail);
      branchByLine.set(detail.line, list);
    }

    const gutterDecorations: GutterCoverageDecoration[] = inst.executableLines.map((line) => {
      const lineCount = normalizedLineHits[line] ?? 0;
      const lineBranches = branchByLine.get(line);
      if (lineCount === 0) {
        return { line, status: 'uncovered', hits: 0 };
      }
      if (lineBranches && lineBranches.some((b) => b.armsCovered < b.armsTotal)) {
        return { line, status: 'partial', hits: lineCount };
      }
      return { line, status: 'covered', hits: lineCount };
    });

    const linesSummary = {
      covered: coveredLines.length,
      total: inst.executableLines.length,
      pct: toPct(coveredLines.length, inst.executableLines.length),
    };
    const branchesSummary = {
      covered: fileBranchesCovered,
      total: fileBranchesTotal,
      pct: toPct(fileBranchesCovered, fileBranchesTotal),
    };
    const functionsSummary = {
      covered: fileFnsCovered,
      total: inst.functions.length,
      pct: toPct(fileFnsCovered, inst.functions.length),
    };
    const statementsSummary = { ...linesSummary };

    totalLines += linesSummary.total;
    coveredLinesCount += linesSummary.covered;
    totalBranches += branchesSummary.total;
    coveredBranchesCount += branchesSummary.covered;
    totalFunctions += functionsSummary.total;
    coveredFunctionsCount += functionsSummary.covered;

    files.push({
      file: inst.filePath,
      lines: linesSummary,
      branches: branchesSummary,
      functions: functionsSummary,
      statements: statementsSummary,
    });

    fileMap[inst.filePath] = {
      file: inst.filePath,
      lines: linesSummary,
      branches: {
        ...branchesSummary,
        details: branchDetails,
      },
      functions: functionsSummary,
      statements: statementsSummary,
      coveredLines,
      uncoveredLines,
      lineHits: normalizedLineHits,
      gutterDecorations,
    };
  }

  return {
    linesPct: toPct(coveredLinesCount, totalLines),
    branchesPct: toPct(coveredBranchesCount, totalBranches),
    functionsPct: toPct(coveredFunctionsCount, totalFunctions),
    statementsPct: toPct(coveredLinesCount, totalLines),
    files,
    fileMap,
  };
}
