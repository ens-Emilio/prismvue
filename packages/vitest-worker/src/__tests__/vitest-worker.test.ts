import { describe, it, expect, vi } from 'vitest';
import {
  // Runner (F101-F107, F109-F111, F125)
  runTestsInBrowser,
  runTestsHeadless,
  runSingleTest,
  prepareTestBundle,
  createTestRunnerHTML,
  TestWatchController,
  extractTestLocations,
  computeAssertionDiff,
  createVueTestUtilsShim,
  createTestingLibraryShim,
  filterTestSuites,
  TestHistoryStore,
  SnapshotTestManager,
  exportTestReportJson,
  exportTestReportJUnit,
  // Coverage (F108)
  instrumentCodeForCoverage,
  createCoverageCollector,
  computeCoverageReport,
  // Linter & Diagnostics (F112-F115)
  lintProjectFiles,
  applyLintQuickFix,
  applyAllLintQuickFixes,
  groupDiagnostics,
  filterDiagnostics,
  getDiagnosticCounts,
  // Console Engine (F116-F121)
  serializeConsoleValue,
  ConsoleSessionManager,
  filterConsoleEntries,
  evaluateReplExpression,
  // Static Analysis (F122-F124)
  runProjectTypecheck,
  detectCircularDependencies,
  detectDeadCode,
  // Worker entry
  createVitestWorker,
} from '../index.js';

describe('@prismvue/vitest-worker — Phase 5 (F101–F125)', () => {
  // -------------------------------------------------------------------------
  // F101 — Vitest Browser Mode Runner & Headless Node Fallback
  // -------------------------------------------------------------------------
  describe('F101: Vitest Runner (Browser HTML + Headless Fallback)', () => {
    it('executes unit tests in headless fallback with module imports and assertions', async () => {
      const projectFiles = {
        'src/math.ts': `
          export function add(a: number, b: number): number {
            return a + b;
          }
          export function multiply(a: number, b: number): number {
            return a * b;
          }
        `,
        'src/math.test.ts': `
          import { describe, it, expect } from 'vitest';
          import { add, multiply } from './math';

          describe('math utils', () => {
            it('adds two numbers', () => {
              expect(add(2, 3)).toBe(5);
            });
            it('multiplies two numbers', () => {
              expect(multiply(4, 5)).toBe(20);
            });
            it('reports failing assertion with diff', () => {
              expect({ count: 1 }).toEqual({ count: 2 });
            });
            it.skip('skipped test', () => {
              expect(true).toBe(false);
            });
          });
        `,
      };

      const result = await runTestsInBrowser(['src/math.test.ts'], projectFiles);
      expect(result.passed).toBe(2);
      expect(result.failed).toBe(1);
      expect(result.skipped).toBe(1);
      expect(result.total).toBe(4);
      expect(result.suites).toHaveLength(1);
      const failingTest = result.suites[0]?.tests.find((t) => t.status === 'fail');
      expect(failingTest?.diff?.equal).toBe(false);
    });

    it('generates isolated browser runner HTML and bundle code', async () => {
      const bundle = await prepareTestBundle(['src/a.test.ts'], {
        'src/a.test.ts': 'it("ok", () => {})',
      });
      expect(bundle).toContain('src/a.test.ts');
      const html = createTestRunnerHTML(bundle);
      expect(html).toContain('<!DOCTYPE html>');
      expect(html).toContain('vitest-results');
    });
  });

  // -------------------------------------------------------------------------
  // F102 — Automatic Watch Mode (Affected Test Re-execution)
  // -------------------------------------------------------------------------
  describe('F102: TestWatchController', () => {
    it('identifies transitively affected test files and re-runs only them', async () => {
      const files = {
        'src/base.ts': 'export const factor = 2;',
        'src/calc.ts': `import { factor } from './base'; export const calc = (n: number) => n * factor;`,
        'src/other.ts': 'export const other = () => 42;',
        'src/calc.test.ts': `
          import { it, expect } from 'vitest';
          import { calc } from './calc';
          it('computes calc', () => { expect(calc(5)).toBe(10); });
        `,
        'src/other.test.ts': `
          import { it, expect } from 'vitest';
          import { other } from './other';
          it('computes other', () => { expect(other()).toBe(42); });
        `,
      };

      const watcher = new TestWatchController(files);
      expect(watcher.getAffectedTestFiles(['src/base.ts'])).toEqual(['src/calc.test.ts']);
      expect(watcher.getAffectedTestFiles(['src/other.ts'])).toEqual(['src/other.test.ts']);

      watcher.start();
      const listener = vi.fn();
      watcher.subscribe(listener);

      const event = await watcher.onFileChange('src/base.ts', 'export const factor = 3;');
      expect(event).not.toBeNull();
      expect(event?.affectedTestFiles).toEqual(['src/calc.test.ts']);
      expect(event?.result.failed).toBe(1); // 5 * 3 = 15 !== 10
      expect(listener).toHaveBeenCalledTimes(1);

      watcher.stop();
      const inactiveEvent = await watcher.onFileChange('src/base.ts', 'export const factor = 2;');
      expect(inactiveEvent).toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // F103 — Single File / Single Test Case Execution
  // -------------------------------------------------------------------------
  describe('F103: runSingleTest', () => {
    it('runs only the matching it()/test() case by name or RegExp', async () => {
      const files = {
        'src/app.test.ts': `
          import { describe, it, expect } from 'vitest';
          describe('App', () => {
            it('renders header', () => { expect(1).toBe(1); });
            it('handles submit', () => { expect(2).toBe(2); });
            it('resets form', () => { expect(3).toBe(3); });
          });
        `,
      };

      const res = await runSingleTest({
        testFile: 'src/app.test.ts',
        projectFiles: files,
        testName: 'handles submit',
      });

      expect(res.total).toBe(1);
      expect(res.passed).toBe(1);
      expect(res.suites[0]?.tests[0]?.name).toBe('handles submit');
    });
  });

  // -------------------------------------------------------------------------
  // F104 — Gutter Parser for Inline Run/Debug Test Buttons
  // -------------------------------------------------------------------------
  describe('F104: extractTestLocations', () => {
    it('extracts line numbers, modifiers, and nested suite paths for describe/it/test', () => {
      const code = [
        `import { describe, it, test } from 'vitest';`,
        `describe('Counter', () => {`,
        `  it('starts at zero', () => {});`,
        `  test.skip('increments on click', () => {});`,
        `  describe('edge cases', () => {`,
        `    it.only('handles negative', () => {});`,
        `  });`,
        `});`,
      ].join('\n');

      const locations = extractTestLocations(code);
      expect(locations).toHaveLength(5);
      expect(locations[0]).toMatchObject({ kind: 'describe', name: 'Counter', line: 2 });
      expect(locations[1]).toMatchObject({
        kind: 'it',
        name: 'starts at zero',
        line: 3,
        fullName: 'Counter > starts at zero',
      });
      expect(locations[2]).toMatchObject({
        kind: 'test',
        name: 'increments on click',
        line: 4,
        modifiers: ['skip'],
      });
      expect(locations[4]).toMatchObject({
        kind: 'it',
        name: 'handles negative',
        line: 6,
        modifiers: ['only'],
        fullName: 'Counter > edge cases > handles negative',
      });
    });
  });

  // -------------------------------------------------------------------------
  // F105 — Rich Assertion Diff Engine with Syntax Highlight Tokens
  // -------------------------------------------------------------------------
  describe('F105: computeAssertionDiff', () => {
    it('produces line-level LCS diff and syntax highlight tokens', () => {
      const diff = computeAssertionDiff(
        { name: 'Prism', count: 1, active: true },
        { name: 'Prism', count: 2, active: false }
      );

      expect(diff.equal).toBe(false);
      expect(diff.lines.some((l) => l.type === 'removed' && l.value.includes('"count": 1'))).toBe(true);
      expect(diff.lines.some((l) => l.type === 'added' && l.value.includes('"count": 2'))).toBe(true);
      expect(diff.summary).toContain('- Expected');
      expect(diff.summary).toContain('+ Received');

      const countLine = diff.lines.find((l) => l.value.includes('"count"'));
      expect(countLine?.tokens.some((t) => t.type === 'key')).toBe(true);
      expect(countLine?.tokens.some((t) => t.type === 'number')).toBe(true);
    });

    it('reports equal=true when values match', () => {
      const diff = computeAssertionDiff([1, 2], [1, 2]);
      expect(diff.equal).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // F106 — @vue/test-utils Shim
  // -------------------------------------------------------------------------
  describe('F106: createVueTestUtilsShim', () => {
    it('supports mount, shallowMount, props, trigger, emit, setProps, and flushPromises', async () => {
      const { mount, shallowMount, flushPromises } = createVueTestUtilsShim();
      const Counter = {
        template: `<div><span class="count">{{ count }}</span><button @click="inc">Add</button><ChildWidget /></div>`,
        setup(props: Record<string, unknown>, { emit }: { emit: (e: string, ...a: unknown[]) => void }) {
          const state = { value: Number(props['initial'] ?? 0) };
          const inc = () => {
            state.value += 1;
            emit('change', state.value);
          };
          return { count: state, inc };
        },
      };

      const wrapper = mount(Counter, { props: { initial: 1 } });
      expect(wrapper.find('.count').text()).toBe('1');
      await wrapper.find('button').trigger('click');
      expect(wrapper.find('.count').text()).toBe('2');
      expect(wrapper.emitted('change')).toEqual([[2]]);

      await wrapper.setProps({ initial: 10 });
      expect(wrapper.props('initial')).toBe(10);
      await flushPromises();

      const shallow = shallowMount(Counter, { props: { initial: 0 } });
      expect(shallow.html()).toContain('childwidget-stub');
    });
  });

  // -------------------------------------------------------------------------
  // F107 — @testing-library/vue Shim
  // -------------------------------------------------------------------------
  describe('F107: createTestingLibraryShim', () => {
    it('supports render, screen queries, and fireEvent interactions', async () => {
      const { render, screen, fireEvent, cleanup } = createTestingLibraryShim();
      const Comp = {
        template: `<section><h1>Hello {{ name }}</h1><button data-testid="save-btn" @click="onSave">Save</button></section>`,
        setup(_props: Record<string, unknown>, { emit }: { emit: (e: string, ...a: unknown[]) => void }) {
          return {
            name: 'Vue',
            onSave: () => emit('saved', true),
          };
        },
      };

      const { emitted } = render(Comp);
      expect(screen.getByText('Hello Vue').exists()).toBe(true);
      expect(screen.getByRole('button').text()).toBe('Save');
      const btn = screen.getByTestId('save-btn');
      await fireEvent.click(btn);
      expect(emitted('saved')).toEqual([[true]]);
      cleanup();
      expect(screen.queryByTestId('save-btn')).toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // F108 — Code Instrumentation & Line/Branch Coverage
  // -------------------------------------------------------------------------
  describe('F108: Coverage Instrumentation & Report', () => {
    it('instruments code and computes line/branch coverage with gutter decorations', async () => {
      const files = {
        'src/logic.ts': [
          'export function classify(n: number): string {',
          '  if (n > 0) {',
          '    return "positive";',
          '  }',
          '  const zero = "non-positive";',
          '  return zero;',
          '}',
        ].join('\n'),
        'src/logic.test.ts': `
          import { it, expect } from 'vitest';
          import { classify } from './logic';
          it('classifies positive', () => {
            expect(classify(5)).toBe('positive');
          });
        `,
      };

      const res = await runTestsHeadless(['src/logic.test.ts'], files, { collectCoverage: true });
      expect(res.coverageReport).toBeDefined();
      const logicCov = res.coverageReport?.fileMap['src/logic.ts'];
      expect(logicCov).toBeDefined();
      expect(logicCov!.coveredLines.length).toBeGreaterThan(0);
      expect(logicCov!.uncoveredLines.length).toBeGreaterThan(0);
      expect(logicCov!.gutterDecorations.some((d) => d.status === 'covered' || d.status === 'partial')).toBe(true);
      expect(logicCov!.gutterDecorations.some((d) => d.status === 'uncovered')).toBe(true);

      // Direct coverage API check
      const inst = instrumentCodeForCoverage('src/sample.ts', 'const a = 1;\nconst b = 2;\n');
      const collector = createCoverageCollector();
      collector.hitLine('src/sample.ts', 1);
      const report = computeCoverageReport([inst], collector.getHits());
      expect(report.linesPct).toBe(50);
    });
  });

  // -------------------------------------------------------------------------
  // F109 — Filter Test Suites by Status & Text Search
  // -------------------------------------------------------------------------
  describe('F109: filterTestSuites', () => {
    it('filters suites by status and text query and recalculates counts', () => {
      const result = {
        passed: 2,
        failed: 1,
        skipped: 1,
        total: 4,
        duration: 50,
        suites: [
          {
            name: 'AuthSuite',
            tests: [
              { name: 'logs in user', status: 'pass' as const, duration: 10 },
              { name: 'rejects bad password', status: 'fail' as const, duration: 15, error: 'Invalid creds' },
            ],
          },
          {
            name: 'CartSuite',
            tests: [
              { name: 'adds item', status: 'pass' as const, duration: 12 },
              { name: 'applies coupon', status: 'skip' as const, duration: 0 },
            ],
          },
        ],
      };

      const failedOnly = filterTestSuites(result, { status: 'fail' });
      expect(failedOnly.total).toBe(1);
      expect(failedOnly.failed).toBe(1);
      expect(failedOnly.suites[0]?.name).toBe('AuthSuite');

      const searchCart = filterTestSuites(result, { query: 'coupon' });
      expect(searchCart.total).toBe(1);
      expect(searchCart.skipped).toBe(1);
    });
  });

  // -------------------------------------------------------------------------
  // F110 — Test History Store
  // -------------------------------------------------------------------------
  describe('F110: TestHistoryStore', () => {
    it('tracks execution history, suite trends, and per-case durations', () => {
      const store = new TestHistoryStore(10);
      store.recordRun(
        {
          passed: 2,
          failed: 0,
          skipped: 0,
          total: 2,
          duration: 30,
          suites: [
            {
              name: 'SuiteA',
              tests: [
                { name: 'case 1', status: 'pass', duration: 10 },
                { name: 'case 2', status: 'pass', duration: 20 },
              ],
            },
          ],
        },
        { label: 'run-1' }
      );
      store.recordRun(
        {
          passed: 1,
          failed: 1,
          skipped: 0,
          total: 2,
          duration: 50,
          suites: [
            {
              name: 'SuiteA',
              tests: [
                { name: 'case 1', status: 'pass', duration: 15 },
                { name: 'case 2', status: 'fail', duration: 35, error: 'boom' },
              ],
            },
          ],
        },
        { label: 'run-2' }
      );

      expect(store.getHistory()).toHaveLength(2);
      expect(store.getAverageDuration()).toBe(40);
      expect(store.getSuiteTrend('SuiteA').map((s) => s.duration)).toEqual([30, 50]);
      expect(store.getTestTrend('SuiteA', 'case 2').map((t) => t.status)).toEqual(['pass', 'fail']);
    });
  });

  // -------------------------------------------------------------------------
  // F111 — In-Browser Snapshot Testing Manager
  // -------------------------------------------------------------------------
  describe('F111: SnapshotTestManager', () => {
    it('creates, compares, fails with diff, and updates snapshots via UI action', () => {
      const snaps = new SnapshotTestManager();
      const first = snaps.matchSnapshot('App.test.ts', 'renders card', '<div>Hello</div>');
      expect(first.pass).toBe(true);
      expect(first.status).toBe('added');

      const matched = snaps.matchSnapshot('App.test.ts', 'renders card', '<div>Hello</div>');
      expect(matched.pass).toBe(true);
      expect(matched.status).toBe('matched');

      const failed = snaps.matchSnapshot('App.test.ts', 'renders card', '<div>Changed</div>');
      expect(failed.pass).toBe(false);
      expect(failed.status).toBe('failed');
      expect(failed.diff?.equal).toBe(false);

      expect(snaps.updateAllFailed()).toBe(1);
      const afterUpdate = snaps.matchSnapshot('App.test.ts', 'renders card', '<div>Changed</div>');
      expect(afterUpdate.pass).toBe(true);
      expect(afterUpdate.status).toBe('matched');

      const summary = snaps.getSummary();
      expect(summary.added).toBe(1);
      expect(summary.updated).toBe(1);
      expect(summary.failed).toBe(1);
    });
  });

  // -------------------------------------------------------------------------
  // F112 & F113 — Vue/TS In-Worker Linter + Quick-Fix Engine
  // -------------------------------------------------------------------------
  describe('F112 & F113: Linter & Quick-Fixes', () => {
    it('detects Vue and ESLint/TS rule violations and applies quick-fixes', () => {
      const vueSource = [
        '<template>',
        '  <ul>',
        '    <li v-for="(item, unusedIdx) in items">{{ item }}</li>',
        '  </ul>',
        '  <div v-html="rawHtml"></div>',
        '</template>',
        '<script setup lang="ts">',
        'let greeting = "hi";',
        'const neverUsed = 123;',
        'if (greeting == "hi") {',
        '  console.log(greeting);',
        '  debugger;',
        '}',
        '</script>',
      ].join('\n');

      const diagnostics = lintProjectFiles({ 'src/Card.vue': vueSource });
      const ruleIds = new Set(diagnostics.map((d) => d.ruleId));

      expect(ruleIds.has('vue/multi-word-component-names')).toBe(true);
      expect(ruleIds.has('vue/require-v-for-key')).toBe(true);
      expect(ruleIds.has('vue/no-unused-vars')).toBe(true);
      expect(ruleIds.has('vue/no-v-html')).toBe(true);
      expect(ruleIds.has('prefer-const')).toBe(true);
      expect(ruleIds.has('eqeqeq')).toBe(true);
      expect(ruleIds.has('no-console')).toBe(true);
      expect(ruleIds.has('no-debugger')).toBe(true);

      // Single quick-fix test
      const eqDiag = diagnostics.find((d) => d.ruleId === 'eqeqeq');
      expect(eqDiag?.fix).toBeDefined();
      const singleFixed = applyLintQuickFix(vueSource, eqDiag!.fix!);
      expect(singleFixed).toContain('greeting === "hi"');

      // Apply all non-overlapping quick-fixes
      const { content: allFixed, appliedCount } = applyAllLintQuickFixes(vueSource, diagnostics);
      expect(appliedCount).toBeGreaterThanOrEqual(5);
      expect(allFixed).toContain(':key="item"');
      expect(allFixed).toContain('v-text="rawHtml"');
      expect(allFixed).toContain('const greeting = "hi"');
      expect(allFixed).toContain('greeting === "hi"');
      expect(allFixed).not.toContain('debugger');
    });
  });

  // -------------------------------------------------------------------------
  // F114 & F115 — Diagnostic Aggregation, Grouping & Filtering
  // -------------------------------------------------------------------------
  describe('F114 & F115: Diagnostic Aggregator', () => {
    it('groups, filters, and counts diagnostics across TS, Vue, and ESLint sources', () => {
      const diagnostics = [
        { file: 'src/App.vue', message: 'Missing key', severity: 'error' as const, source: 'vue' as const },
        { file: 'src/App.vue', message: 'Use const', severity: 'warning' as const, source: 'eslint' as const },
        { file: 'src/main.ts', message: 'Type mismatch', severity: 'error' as const, source: 'ts' as const },
      ];

      const counts = getDiagnosticCounts(diagnostics);
      expect(counts.total).toBe(3);
      expect(counts.bySeverity.error).toBe(2);
      expect(counts.bySeverity.warning).toBe(1);
      expect(counts.bySource['vue']).toBe(1);
      expect(counts.bySource['ts']).toBe(1);
      expect(counts.bySource['eslint']).toBe(1);

      const byFile = groupDiagnostics(diagnostics, 'file');
      expect(byFile).toHaveLength(2);

      const onlyErrors = filterDiagnostics(diagnostics, { severities: ['error'], sources: ['ts'] });
      expect(onlyErrors).toHaveLength(1);
      expect(onlyErrors[0]?.file).toBe('src/main.ts');
    });
  });

  // -------------------------------------------------------------------------
  // F116–F121 — Console Engine (Serializer, Table/Group/Time/%c, REPL, Filter, Preserve/Export, Dedup)
  // -------------------------------------------------------------------------
  describe('F116–F121: Console Engine', () => {
    it('F116: serializes nested objects, arrays, maps, sets, and circular refs', () => {
      const cyclic: Record<string, unknown> = { name: 'node', items: [1, 2, 3] };
      cyclic['self'] = cyclic;

      const node = serializeConsoleValue(cyclic);
      expect(node.type).toBe('object');
      expect(node.expandable).toBe(true);
      const selfChild = node.children?.find((c) => c.key === 'self');
      expect(selfChild?.value.circular).toBe(true);
      expect(selfChild?.value.preview).toBe('[Circular]');
    });

    it('F117, F119, F120, F121: supports table, group, time, %c, filtering, preserveLog, export, and duplicate grouping', () => {
      let clock = 1000;
      const consoleMgr = new ConsoleSessionManager({ now: () => clock });

      // F121: consecutive duplicate grouping
      consoleMgr.log('repeated');
      consoleMgr.log('repeated');
      consoleMgr.log('repeated');
      expect(consoleMgr.getEntries()).toHaveLength(1);
      expect(consoleMgr.getEntries()[0]?.repeatCount).toBe(3);

      // F117: %c formatting
      const styled = consoleMgr.info('%cHello %cPrism', 'color: red', 'font-weight: bold');
      expect(styled.styledSegments).toEqual([
        { text: 'Hello ', style: 'color: red' },
        { text: 'Prism', style: 'font-weight: bold' },
      ]);

      // F117: console.table
      const tableEntry = consoleMgr.table([{ id: 1, name: 'A' }, { id: 2, name: 'B' }]);
      expect(tableEntry.kind).toBe('table');
      expect(tableEntry.table?.columns).toEqual(['(index)', 'id', 'name']);
      expect(tableEntry.table?.rows).toHaveLength(2);

      // F117: group/groupEnd
      consoleMgr.group('Batch');
      const nested = consoleMgr.warn('inside group');
      expect(nested.groupDepth).toBe(1);
      consoleMgr.groupEnd();

      // F117: time/timeEnd
      consoleMgr.time('render');
      clock += 42;
      const timerEntry = consoleMgr.timeEnd('render');
      expect(timerEntry.elapsedMs).toBe(42);
      expect(timerEntry.timerLabel).toBe('render');

      // F119: level + regex filtering
      const warnOnly = filterConsoleEntries(consoleMgr.getEntries(), { levels: ['warn'] });
      expect(warnOnly).toHaveLength(1);
      const regexFiltered = consoleMgr.getEntries({ query: 'hello\\s+prism', regex: true });
      expect(regexFiltered).toHaveLength(1);

      // F120: preserveLog & export
      consoleMgr.setPreserveLog(true);
      expect(consoleMgr.onNavigation()).toBe(false);
      expect(consoleMgr.getEntries().length).toBeGreaterThan(0);

      const textExport = consoleMgr.exportLogs('text');
      expect(textExport).toContain('(x3)');
      const jsonExport = JSON.parse(consoleMgr.exportLogs('json'));
      expect(jsonExport.preserveLog).toBe(true);
      expect(jsonExport.entries.length).toBe(consoleMgr.getEntries().length);

      consoleMgr.setPreserveLog(false);
      expect(consoleMgr.onNavigation()).toBe(true);
      expect(consoleMgr.getEntries()).toHaveLength(0);
    });

    it('F118: evaluates safe REPL expressions in preview context and blocks dangerous globals', () => {
      const ok = evaluateReplExpression('count * 2 + user.score', {
        count: 5,
        user: { score: 10 },
      });
      expect(ok.ok).toBe(true);
      expect(ok.value).toBe(20);
      expect(ok.serialized?.type).toBe('number');

      const objLiteral = evaluateReplExpression('{ a: 1, b: 2 }');
      expect(objLiteral.ok).toBe(true);
      expect(objLiteral.value).toEqual({ a: 1, b: 2 });

      const blocked = evaluateReplExpression('process.exit(1)');
      expect(blocked.ok).toBe(false);
      expect(blocked.error).toContain('blocked');
    });
  });

  // -------------------------------------------------------------------------
  // F122 — Project Typecheck (vue-tsc style)
  // -------------------------------------------------------------------------
  describe('F122: runProjectTypecheck', () => {
    it('detects missing imports, missing named exports, type mismatches, and Vue prop errors', () => {
      const files = {
        'src/utils.ts': `export const existing = 1;`,
        'src/Counter.vue': `
          <template><div>{{ count }}</div></template>
          <script setup lang="ts">
          const props = defineProps<{ count: number; label?: string }>();
          const broken: number = "not-a-number";
          </script>
        `,
        'src/App.vue': `
          <template>
            <Counter :count="'wrong'" />
          </template>
          <script setup lang="ts">
          import Counter from './Counter.vue';
          import { nonExistent } from './utils';
          import missing from './does-not-exist';
          </script>
        `,
      };

      const result = runProjectTypecheck(files);
      expect(result.success).toBe(false);
      const codes = new Set(result.diagnostics.map((d) => d.code));
      expect(codes.has('TS2307')).toBe(true); // missing module
      expect(codes.has('TS2305')).toBe(true); // missing named export
      expect(codes.has('TS2322')).toBe(true); // type mismatch (var + Vue prop)
    });
  });

  // -------------------------------------------------------------------------
  // F123 — Circular Dependency Detector
  // -------------------------------------------------------------------------
  describe('F123: detectCircularDependencies', () => {
    it('detects exact circular dependency cycles across files', () => {
      const files = {
        'src/a.ts': `import { b } from './b'; export const a = () => b();`,
        'src/b.ts': `import { c } from './c'; export const b = () => c();`,
        'src/c.ts': `import { a } from './a'; export const c = () => a();`,
        'src/clean.ts': `export const clean = 1;`,
      };

      const report = detectCircularDependencies(files);
      expect(report.hasCycles).toBe(true);
      expect(report.cycles).toHaveLength(1);
      expect(report.cycles[0]?.cycle).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/a.ts']);
    });
  });

  // -------------------------------------------------------------------------
  // F124 — Dead Code Detector (Unused Files & Exports)
  // -------------------------------------------------------------------------
  describe('F124: detectDeadCode', () => {
    it('detects unreachable files and unused named exports', () => {
      const files = {
        'src/main.ts': `import { usedFn } from './helpers'; usedFn();`,
        'src/helpers.ts': `
          export function usedFn() { return 1; }
          export function unusedFn() { return 2; }
          export const UNUSED_CONST = 99;
        `,
        'src/orphan.ts': `export const lonely = true;`,
      };

      const report = detectDeadCode(files, ['src/main.ts']);
      expect(report.unusedFiles).toEqual(['src/orphan.ts']);
      expect(report.unusedExports.map((e) => e.exportName).sort()).toEqual(['UNUSED_CONST', 'unusedFn']);
    });
  });

  // -------------------------------------------------------------------------
  // F125 — JSON & JUnit XML Test Report Export
  // -------------------------------------------------------------------------
  describe('F125: exportTestReportJson & exportTestReportJUnit', () => {
    it('exports valid JSON and JUnit XML reports with proper escaping', () => {
      const result = {
        passed: 1,
        failed: 1,
        skipped: 1,
        total: 3,
        duration: 125,
        suites: [
          {
            name: 'Suite <Core>',
            tests: [
              { name: 'passes ok', status: 'pass' as const, duration: 25 },
              { name: 'fails "badly"', status: 'fail' as const, duration: 100, error: 'Expected 1 < 0 & true' },
              { name: 'pending', status: 'skip' as const, duration: 0 },
            ],
          },
        ],
      };

      const jsonStr = exportTestReportJson(result, { projectName: 'demo' });
      const parsed = JSON.parse(jsonStr);
      expect(parsed.projectName).toBe('demo');
      expect(parsed.summary.total).toBe(3);

      const xml = exportTestReportJUnit(result, { name: 'PrismVue' });
      expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
      expect(xml).toContain('<testsuites name="PrismVue" tests="3" failures="1" skipped="1" time="0.125">');
      expect(xml).toContain('name="Suite &lt;Core&gt;"');
      expect(xml).toContain('<failure message="Expected 1 &lt; 0 &amp; true">');
      expect(xml).toContain('<skipped/>');
    });
  });

  // -------------------------------------------------------------------------
  // Worker Integration Sanity Check
  // -------------------------------------------------------------------------
  describe('createVitestWorker integration', () => {
    it('creates a worker controller safely in Node and runs tests', async () => {
      const worker = createVitestWorker();
      const res = await worker.runTests({
        type: 'test',
        requestId: 'req-1',
        payload: {
          testFiles: ['src/smoke.test.ts'],
          projectFiles: {
            'src/smoke.test.ts': `it('works', () => { expect(1 + 1).toBe(2); });`,
          },
        },
      });
      expect(res.passed).toBe(1);
      expect(worker.getHistoryStore().getHistory().length).toBeGreaterThanOrEqual(1);
    });
  });
});
