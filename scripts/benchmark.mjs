#!/usr/bin/env node
/**
 * PrismVue SFC Compilation & HMR Benchmark (F249)
 *
 * Usage:
 *   node scripts/benchmark.mjs
 *   node scripts/benchmark.mjs --iterations 50 --json
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const args = { iterations: 30, warmup: 5, json: false };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--json') {
      args.json = true;
    } else if (token === '--iterations' && argv[i + 1]) {
      args.iterations = Math.max(1, Number.parseInt(argv[++i], 10) || 30);
    } else if (token === '--warmup' && argv[i + 1]) {
      args.warmup = Math.max(0, Number.parseInt(argv[++i], 10) || 5);
    }
  }
  return args;
}

async function loadSfcCompiler() {
  try {
    return await import('@vue/compiler-sfc');
  } catch {
    const workerCompilerPath = path.resolve(
      rootDir,
      'packages/vite-worker/node_modules/@vue/compiler-sfc/dist/compiler-sfc.esm-browser.js'
    );
    return await import(pathToFileURL(workerCompilerPath).href);
  }
}

function buildFixtures() {
  const smallSfc = `<script setup lang="ts">
import { ref } from 'vue';
const count = ref(0);
</script>
<template>
  <button @click="count++">Count: {{ count }}</button>
</template>
<style scoped>
button { padding: 8px 12px; border-radius: 6px; }
</style>`;

  const mediumRows = Array.from(
    { length: 25 },
    (_, i) => `  <li class="row-${i}"><span>{{ items[${i}]?.label ?? 'Item ${i}' }}</span><button @click="select(${i})">Select</button></li>`
  ).join('\n');

  const mediumSfc = `<script setup lang="ts">
import { ref, computed } from 'vue';
interface Item { id: number; label: string; active: boolean }
const items = ref<Item[]>(Array.from({ length: 25 }, (_, i) => ({ id: i, label: 'Item ' + i, active: i % 2 === 0 })));
const selected = ref<number | null>(null);
const activeCount = computed(() => items.value.filter((item) => item.active).length);
function select(idx: number) { selected.value = idx; }
</script>
<template>
  <section class="panel">
    <header><h2>Active: {{ activeCount }}</h2></header>
    <ul>
${mediumRows}
    </ul>
  </section>
</template>
<style scoped>
.panel { display: grid; gap: 12px; }
ul { list-style: none; padding: 0; }
li { display: flex; justify-content: space-between; padding: 4px 8px; }
</style>`;

  const largeBlocks = Array.from(
    { length: 100 },
    (_, i) => `  <div class="card" :data-index="${i}"><h3>Card ${i}</h3><p>{{ title }} - {{ count + ${i} }}</p></div>`
  ).join('\n');

  const largeSfc = `<script setup lang="ts">
import { ref, computed, watch } from 'vue';
const title = ref('PrismVue Stress Fixture');
const count = ref(1);
const doubled = computed(() => count.value * 2);
watch(count, (next) => { if (next > 1000) count.value = 0; });
</script>
<template>
  <main class="grid" :data-doubled="doubled">
${largeBlocks}
  </main>
</template>
<style scoped>
.grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.card { border: 1px solid #333; padding: 8px; border-radius: 4px; }
</style>`;

  return [
    { name: 'small-sfc', filename: 'SmallCounter.vue', source: smallSfc },
    { name: 'medium-sfc', filename: 'MediumList.vue', source: mediumSfc },
    { name: 'large-sfc', filename: 'LargeGrid.vue', source: largeSfc },
  ];
}

function compileSfcFull(compiler, filename, source, id) {
  const { descriptor, errors } = compiler.parse(source, { filename });
  if (errors.length > 0) {
    throw new Error(`SFC parse failed for ${filename}: ${errors[0].message}`);
  }

  let scriptCode = '';
  let bindings;
  if (descriptor.script || descriptor.scriptSetup) {
    const compiledScript = compiler.compileScript(descriptor, {
      id,
      inlineTemplate: false,
    });
    scriptCode = compiledScript.content;
    bindings = compiledScript.bindings;
  }

  let templateCode = '';
  if (descriptor.template) {
    const compiledTemplate = compiler.compileTemplate({
      source: descriptor.template.content,
      filename,
      id,
      scoped: descriptor.styles.some((s) => s.scoped),
      compilerOptions: { bindingMetadata: bindings },
    });
    templateCode = compiledTemplate.code;
  }

  const styles = descriptor.styles.map((style) =>
    compiler.compileStyle({
      source: style.content,
      filename,
      id: `data-v-${id}`,
      scoped: Boolean(style.scoped),
    }).code
  );

  return {
    scriptBytes: Buffer.byteLength(scriptCode),
    templateBytes: Buffer.byteLength(templateCode),
    styleBytes: styles.reduce((sum, css) => sum + Buffer.byteLength(css), 0),
  };
}

function compileHmrTemplateOnly(compiler, filename, source, id) {
  const { descriptor } = compiler.parse(source, { filename });
  if (!descriptor.template) return 0;
  const compiled = compiler.compileTemplate({
    source: descriptor.template.content,
    filename,
    id,
    scoped: descriptor.styles.some((s) => s.scoped),
  });
  return Buffer.byteLength(compiled.code);
}

function computeStats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = samples.reduce((acc, v) => acc + v, 0);
  const avgMs = sum / samples.length;
  const p50Ms = sorted[Math.floor(sorted.length * 0.5)] ?? 0;
  const p95Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
  const minMs = sorted[0] ?? 0;
  const maxMs = sorted[sorted.length - 1] ?? 0;
  const opsPerSec = avgMs > 0 ? 1000 / avgMs : 0;

  return {
    samples: samples.length,
    avgMs: Number(avgMs.toFixed(3)),
    p50Ms: Number(p50Ms.toFixed(3)),
    p95Ms: Number(p95Ms.toFixed(3)),
    minMs: Number(minMs.toFixed(3)),
    maxMs: Number(maxMs.toFixed(3)),
    opsPerSec: Number(opsPerSec.toFixed(1)),
  };
}

function measure(fn, warmup, iterations) {
  for (let i = 0; i < warmup; i++) fn(i);
  const samples = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    fn(i);
    samples.push(performance.now() - start);
  }
  return computeStats(samples);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const compiler = await loadSfcCompiler();
  const fixtures = buildFixtures();

  const results = [];
  for (const fixture of fixtures) {
    const id = fixture.name.replace(/[^a-z0-9]/gi, '');
    const fullCompile = measure(
      (i) => compileSfcFull(compiler, fixture.filename, fixture.source, `${id}${i}`),
      args.warmup,
      args.iterations
    );

    const hmrUpdate = measure(
      (i) => {
        const mutated = fixture.source.replace('</template>', `<!-- hmr-${i} --></template>`);
        compileHmrTemplateOnly(compiler, fixture.filename, mutated, id);
      },
      args.warmup,
      args.iterations
    );

    results.push({
      fixture: fixture.name,
      sourceBytes: Buffer.byteLength(fixture.source),
      fullCompile,
      hmrUpdate,
    });
  }

  const report = {
    timestamp: new Date().toISOString(),
    nodeVersion: process.version,
    iterations: args.iterations,
    warmup: args.warmup,
    memoryHeapUsedMB: Number((process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(2)),
    results,
  };

  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(`\nPrismVue SFC & HMR Benchmark (Node ${report.nodeVersion}, ${args.iterations} iterations)`);
  console.log('='.repeat(78));
  for (const entry of results) {
    console.log(`\nFixture: ${entry.fixture} (${entry.sourceBytes} bytes)`);
    console.log(
      `  Full SFC Compile : avg=${entry.fullCompile.avgMs}ms  p50=${entry.fullCompile.p50Ms}ms  p95=${entry.fullCompile.p95Ms}ms  (${entry.fullCompile.opsPerSec} ops/s)`
    );
    console.log(
      `  HMR Template Diff: avg=${entry.hmrUpdate.avgMs}ms  p50=${entry.hmrUpdate.p50Ms}ms  p95=${entry.hmrUpdate.p95Ms}ms  (${entry.hmrUpdate.opsPerSec} ops/s)`
    );
  }
  console.log(`\nHeap Used: ${report.memoryHeapUsedMB} MB\n`);
}

main().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
