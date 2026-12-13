import type { TestResult } from '@prismvue/shared';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TutorialStep {
  id: string;
  title: string;
  markdown: string;
  targetFile?: string;
  hint?: string;
  initialFiles?: Record<string, string>;
  solutionFiles?: Record<string, string>;
  requiredTests?: string[];
  hiddenTests?: Record<string, string>;
}

export interface TutorialConfig {
  title?: string;
  steps: TutorialStep[];
  initialFiles: Record<string, string>;
  solutionFiles?: Record<string, string>;
  hiddenTests?: Record<string, string>;
  strictOrder?: boolean;
  startStepIndex?: number;
}

export interface TutorialState {
  title?: string;
  currentStepIndex: number;
  totalSteps: number;
  currentStepId: string;
  completedStepIds: string[];
  files: Record<string, string>;
  progressPct: number;
  isComplete: boolean;
}

export interface TutorialValidationResult {
  passed: boolean;
  stepId: string;
  stepIndex: number;
  passedTests: string[];
  failedTests: string[];
  missingRequiredTests: string[];
  canAdvance: boolean;
  message: string;
}

export type DiffLineType = 'unchanged' | 'added' | 'removed';

export interface DiffLine {
  type: DiffLineType;
  content: string;
  oldLineNumber?: number;
  newLineNumber?: number;
}

export interface FileDiff {
  filePath: string;
  lines: DiffLine[];
  additions: number;
  deletions: number;
  hasChanges: boolean;
  unified: string;
}

export interface SolutionDiffResult {
  files: FileDiff[];
  totalAdditions: number;
  totalDeletions: number;
  hasChanges: boolean;
}

export interface HiddenTestCase {
  path: string;
  content: string;
  weight?: number;
  label?: string;
}

export interface ChallengeEvaluationResult {
  passed: boolean;
  score: number;
  maxScore: number;
  scorePct: number;
  publicPassed: number;
  publicTotal: number;
  hiddenPassed: number;
  hiddenTotal: number;
  hiddenFailures: Array<{ name: string; label?: string }>;
}

// ---------------------------------------------------------------------------
// F180: Reset to Initial State
// ---------------------------------------------------------------------------

export function resetToInitialState(initialFiles: Record<string, string>): Record<string, string> {
  const clone: Record<string, string> = {};
  for (const [path, content] of Object.entries(initialFiles)) {
    clone[path] = content;
  }
  return clone;
}

// ---------------------------------------------------------------------------
// F181: Show Solution & Visual Line Diff (LCS)
// ---------------------------------------------------------------------------

export function computeLineDiff(studentCode: string, solutionCode: string): DiffLine[] {
  const oldLines = studentCode === '' ? [] : studentCode.replace(/\r\n/g, '\n').split('\n');
  const newLines = solutionCode === '' ? [] : solutionCode.replace(/\r\n/g, '\n').split('\n');

  const m = oldLines.length;
  const n = newLines.length;

  // Build LCS DP table
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (oldLines[i] === newLines[j]) {
        dp[i]![j] = dp[i + 1]![j + 1]! + 1;
      } else {
        dp[i]![j] = Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
      }
    }
  }

  const diff: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let oldLineNo = 1;
  let newLineNo = 1;

  while (i < m && j < n) {
    if (oldLines[i] === newLines[j]) {
      diff.push({
        type: 'unchanged',
        content: oldLines[i]!,
        oldLineNumber: oldLineNo++,
        newLineNumber: newLineNo++,
      });
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      diff.push({
        type: 'removed',
        content: oldLines[i]!,
        oldLineNumber: oldLineNo++,
      });
      i++;
    } else {
      diff.push({
        type: 'added',
        content: newLines[j]!,
        newLineNumber: newLineNo++,
      });
      j++;
    }
  }

  while (i < m) {
    diff.push({
      type: 'removed',
      content: oldLines[i]!,
      oldLineNumber: oldLineNo++,
    });
    i++;
  }

  while (j < n) {
    diff.push({
      type: 'added',
      content: newLines[j]!,
      newLineNumber: newLineNo++,
    });
    j++;
  }

  return diff;
}

function formatUnifiedDiff(filePath: string, lines: DiffLine[]): string {
  const header = [`--- student/${filePath}`, `+++ solution/${filePath}`];
  const body = lines.map((line) => {
    if (line.type === 'added') return `+${line.content}`;
    if (line.type === 'removed') return `-${line.content}`;
    return ` ${line.content}`;
  });
  return [...header, ...body].join('\n');
}

export function computeSolutionDiff(
  studentFiles: Record<string, string>,
  solutionFiles: Record<string, string>,
  targetFile?: string
): SolutionDiffResult {
  const paths = targetFile
    ? [targetFile]
    : Array.from(new Set([...Object.keys(solutionFiles), ...Object.keys(studentFiles)])).sort();

  const fileDiffs: FileDiff[] = [];
  let totalAdditions = 0;
  let totalDeletions = 0;

  for (const filePath of paths) {
    if (!(filePath in solutionFiles) && !targetFile) {
      continue;
    }
    const studentContent = studentFiles[filePath] ?? '';
    const solutionContent = solutionFiles[filePath] ?? '';
    const lines = computeLineDiff(studentContent, solutionContent);

    let additions = 0;
    let deletions = 0;
    for (const line of lines) {
      if (line.type === 'added') additions++;
      else if (line.type === 'removed') deletions++;
    }

    totalAdditions += additions;
    totalDeletions += deletions;

    fileDiffs.push({
      filePath,
      lines,
      additions,
      deletions,
      hasChanges: additions > 0 || deletions > 0,
      unified: formatUnifiedDiff(filePath, lines),
    });
  }

  return {
    files: fileDiffs,
    totalAdditions,
    totalDeletions,
    hasChanges: totalAdditions > 0 || totalDeletions > 0,
  };
}

// ---------------------------------------------------------------------------
// F199: Hidden Test Cases for Challenges & Courses
// ---------------------------------------------------------------------------

export function mergeHiddenTests(
  visibleFiles: Record<string, string>,
  hiddenTests: HiddenTestCase[] | Record<string, string>
): { mergedFiles: Record<string, string>; hiddenPaths: string[] } {
  const mergedFiles: Record<string, string> = { ...visibleFiles };
  const hiddenPaths: string[] = [];

  if (Array.isArray(hiddenTests)) {
    for (const tc of hiddenTests) {
      mergedFiles[tc.path] = tc.content;
      hiddenPaths.push(tc.path);
    }
  } else {
    for (const [path, content] of Object.entries(hiddenTests)) {
      mergedFiles[path] = content;
      hiddenPaths.push(path);
    }
  }

  return { mergedFiles, hiddenPaths };
}

export function stripHiddenTests(
  files: Record<string, string>,
  hiddenPaths: string[]
): Record<string, string> {
  const hiddenSet = new Set(hiddenPaths);
  const visible: Record<string, string> = {};
  for (const [path, content] of Object.entries(files)) {
    if (!hiddenSet.has(path)) {
      visible[path] = content;
    }
  }
  return visible;
}

export function evaluateChallengeSubmission(
  testResult: TestResult,
  hiddenTestNames: string[],
  weights: Record<string, number> = {},
  hiddenLabels: Record<string, string> = {}
): ChallengeEvaluationResult {
  const hiddenSet = new Set(hiddenTestNames);
  let publicPassed = 0;
  let publicTotal = 0;
  let hiddenPassed = 0;
  let hiddenTotal = 0;
  let score = 0;
  let maxScore = 0;
  const hiddenFailures: Array<{ name: string; label?: string }> = [];

  for (const suite of testResult.suites) {
    const suiteIsHidden = hiddenSet.has(suite.name);
    for (const test of suite.tests) {
      const isHidden = suiteIsHidden || hiddenSet.has(test.name);
      const weight = weights[test.name] ?? weights[suite.name] ?? 1;
      maxScore += weight;

      if (isHidden) {
        hiddenTotal++;
        if (test.status === 'pass') {
          hiddenPassed++;
          score += weight;
        } else {
          // Redact raw error details for hidden tests to prevent leaking test implementation
          hiddenFailures.push({
            name: test.name,
            label: hiddenLabels[test.name] ?? hiddenLabels[suite.name],
          });
        }
      } else {
        publicTotal++;
        if (test.status === 'pass') {
          publicPassed++;
          score += weight;
        }
      }
    }
  }

  const totalTests = publicTotal + hiddenTotal;
  const passed = totalTests > 0 && publicPassed === publicTotal && hiddenPassed === hiddenTotal;
  const scorePct = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;

  return {
    passed,
    score,
    maxScore,
    scorePct,
    publicPassed,
    publicTotal,
    hiddenPassed,
    hiddenTotal,
    hiddenFailures,
  };
}

// ---------------------------------------------------------------------------
// F179: Interactive Tutorial / Step-by-Step Controller
// ---------------------------------------------------------------------------

export class TutorialController {
  private readonly title?: string;
  private readonly steps: TutorialStep[];
  private readonly baseInitialFiles: Record<string, string>;
  private readonly globalSolutionFiles: Record<string, string>;
  private readonly globalHiddenTests: Record<string, string>;
  private readonly strictOrder: boolean;

  private currentStepIndex: number;
  private completedStepIds = new Set<string>();
  private files: Record<string, string>;
  private listeners = new Set<(state: TutorialState) => void>();

  constructor(config: TutorialConfig) {
    if (!config.steps || config.steps.length === 0) {
      throw new Error('TutorialController requires at least one tutorial step');
    }
    this.title = config.title;
    this.steps = config.steps;
    this.baseInitialFiles = resetToInitialState(config.initialFiles);
    this.globalSolutionFiles = config.solutionFiles ? { ...config.solutionFiles } : {};
    this.globalHiddenTests = config.hiddenTests ? { ...config.hiddenTests } : {};
    this.strictOrder = config.strictOrder ?? true;

    const startIdx = config.startStepIndex ?? 0;
    this.currentStepIndex = Math.max(0, Math.min(startIdx, this.steps.length - 1));
    this.files = this.computeInitialFilesForStep(this.currentStepIndex);
  }

  private computeInitialFilesForStep(stepIndex: number): Record<string, string> {
    const step = this.steps[stepIndex];
    const base = resetToInitialState(this.baseInitialFiles);
    if (step?.initialFiles) {
      return { ...base, ...step.initialFiles };
    }
    return base;
  }

  private emitState(): void {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  getCurrentStep(): TutorialStep {
    return this.steps[this.currentStepIndex]!;
  }

  getSteps(): TutorialStep[] {
    return [...this.steps];
  }

  getFiles(): Record<string, string> {
    return { ...this.files };
  }

  getExecutionFiles(): { mergedFiles: Record<string, string>; hiddenPaths: string[] } {
    const step = this.getCurrentStep();
    const combinedHidden = { ...this.globalHiddenTests, ...(step.hiddenTests ?? {}) };
    return mergeHiddenTests(this.files, combinedHidden);
  }

  updateFile(path: string, content: string): void {
    this.files[path] = content;
    this.emitState();
  }

  setFiles(files: Record<string, string>): void {
    this.files = { ...files };
    this.emitState();
  }

  getState(): TutorialState {
    const completedStepIds = Array.from(this.completedStepIds);
    const totalSteps = this.steps.length;
    const progressPct = Math.round((completedStepIds.length / totalSteps) * 100);
    return {
      title: this.title,
      currentStepIndex: this.currentStepIndex,
      totalSteps,
      currentStepId: this.getCurrentStep().id,
      completedStepIds,
      files: { ...this.files },
      progressPct,
      isComplete: completedStepIds.length === totalSteps,
    };
  }

  validateStepWithTestResult(result: TestResult): TutorialValidationResult {
    const step = this.getCurrentStep();
    const passedTests: string[] = [];
    const failedTests: string[] = [];

    for (const suite of result.suites) {
      for (const test of suite.tests) {
        if (test.status === 'pass') {
          passedTests.push(test.name);
        } else if (test.status === 'fail') {
          failedTests.push(test.name);
        }
      }
    }

    const passedSet = new Set(passedTests);
    const missingRequiredTests: string[] = [];

    let passed: boolean;
    if (step.requiredTests && step.requiredTests.length > 0) {
      for (const req of step.requiredTests) {
        if (!passedSet.has(req)) {
          missingRequiredTests.push(req);
        }
      }
      passed = missingRequiredTests.length === 0 && failedTests.length === 0;
    } else {
      passed = result.failed === 0 && result.passed > 0;
    }

    if (passed) {
      this.completedStepIds.add(step.id);
      this.emitState();
    }

    const canAdvance = passed && this.currentStepIndex < this.steps.length - 1;
    const message = passed
      ? `Step "${step.title}" passed!`
      : missingRequiredTests.length > 0
        ? `Missing required tests: ${missingRequiredTests.join(', ')}`
        : `Tests failed (${failedTests.length} failed). Keep trying!`;

    return {
      passed,
      stepId: step.id,
      stepIndex: this.currentStepIndex,
      passedTests,
      failedTests,
      missingRequiredTests,
      canAdvance,
      message,
    };
  }

  nextStep(): TutorialStep | null {
    const current = this.getCurrentStep();
    if (this.strictOrder && !this.completedStepIds.has(current.id)) {
      return null;
    }
    if (this.currentStepIndex >= this.steps.length - 1) {
      return null;
    }
    this.currentStepIndex++;
    const next = this.getCurrentStep();
    if (next.initialFiles) {
      this.files = { ...this.files, ...next.initialFiles };
    }
    this.emitState();
    return next;
  }

  previousStep(): TutorialStep | null {
    if (this.currentStepIndex <= 0) {
      return null;
    }
    this.currentStepIndex--;
    this.emitState();
    return this.getCurrentStep();
  }

  goToStep(index: number): TutorialStep {
    if (index < 0 || index >= this.steps.length) {
      throw new RangeError(`Step index ${index} out of bounds (0..${this.steps.length - 1})`);
    }
    if (this.strictOrder && index > this.currentStepIndex) {
      for (let i = 0; i < index; i++) {
        const s = this.steps[i]!;
        if (!this.completedStepIds.has(s.id)) {
          throw new Error(`Cannot jump to step ${index}: step "${s.id}" is not completed yet`);
        }
      }
    }
    this.currentStepIndex = index;
    this.emitState();
    return this.getCurrentStep();
  }

  resetToInitialState(scope: 'step' | 'all' = 'step'): Record<string, string> {
    if (scope === 'all') {
      this.completedStepIds.clear();
      this.currentStepIndex = 0;
      this.files = this.computeInitialFilesForStep(0);
    } else {
      const step = this.getCurrentStep();
      this.completedStepIds.delete(step.id);
      this.files = this.computeInitialFilesForStep(this.currentStepIndex);
    }
    this.emitState();
    return this.getFiles();
  }

  private getCurrentSolutionFiles(): Record<string, string> {
    const step = this.getCurrentStep();
    return { ...this.globalSolutionFiles, ...(step.solutionFiles ?? {}) };
  }

  showSolution(filePath?: string): SolutionDiffResult {
    const solutionFiles = this.getCurrentSolutionFiles();
    const target = filePath ?? this.getCurrentStep().targetFile;
    return computeSolutionDiff(this.files, solutionFiles, target);
  }

  applySolution(filePath?: string): Record<string, string> {
    const solutionFiles = this.getCurrentSolutionFiles();
    if (filePath) {
      if (filePath in solutionFiles) {
        this.files[filePath] = solutionFiles[filePath]!;
      }
    } else {
      for (const [path, content] of Object.entries(solutionFiles)) {
        this.files[path] = content;
      }
    }
    this.emitState();
    return this.getFiles();
  }

  onStateChange(listener: (state: TutorialState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
