# `@prismvue/embed-sdk`

Official Embed SDK for **PrismVue** — embed interactive Vue 3 playgrounds, step-by-step tutorials, auto-graded challenges, and live documentation demos anywhere on the web.

- **Zero runtime framework dependencies** & `"sideEffects": false` for aggressive tree-shaking (ESM + CJS + TypeScript `.d.ts`).
- **Full bidirectional `postMessage` API** with strict `allowedOrigins` validation for LMS security.
- **Integrations out of the box**: Vanilla JS SDK, Vue 3 `<PrismVueEmbed>`, VitePress Markdown plugin (` ```vue prismvue `), and framework-agnostic Web Component `<prismvue-embed>`.

---

## Installation

```bash
pnpm add @prismvue/embed-sdk
# or
npm install @prismvue/embed-sdk
```

---

## 1. Quick Start — JavaScript / TypeScript SDK

```ts
import { mountEmbed } from '@prismvue/embed-sdk';

const container = document.getElementById('playground')!;

const sdk = await mountEmbed('vue-counter-demo', container, {
  baseUrl: 'https://prismvue.dev',
  view: 'split',
  theme: 'dark',
  file: 'src/App.vue',
  highlight: '10-18',
  hideFiles: ['package.json', 'vite.config.ts'],
  initialTabs: ['src/App.vue', 'src/Counter.vue'],
  autorun: 'preview',
  autoResize: { minHeight: 320, maxHeight: 1200 },
  lazy: true,
  allowedOrigins: ['https://prismvue.dev', 'https://*.prismvue.dev'],
  tokens: { accent: '#42b883', bg: '#0f172a' },
});

// Listen to standardized events
sdk.on('onChange', (filePath, content) => {
  console.log('File edited:', filePath, content.length);
});

sdk.on('onTestComplete', (result) => {
  console.log(`Passed ${result.passed}/${result.total}`);
});

// Control the embedded IDE programmatically
await sdk.setFiles({ 'src/App.vue': '<template><h1>Hello!</h1></template>' });
const files = await sdk.getFiles();
const testResult = await sdk.runTests();
await sdk.setTheme('light');
await sdk.reset();
await sdk.showSolution('src/App.vue');

// Clean up listeners, observers, and pending requests
sdk.destroy();
```

---

## 2. Lazy Loading, Click-to-Load & Auto-Resize

Avoid loading heavy iframes off-screen or before the reader interacts:

```ts
import { mountEmbed } from '@prismvue/embed-sdk';

// Load only when scrolled into the viewport (IntersectionObserver)
const lazySdk = await mountEmbed('my-project', el, {
  lazy: { rootMargin: '200px 0px', threshold: 0.05 },
});

// Render a lightweight placeholder until the user clicks
const clickSdk = await mountEmbed('my-project', el, {
  clickToLoad: {
    title: 'Vue 3 Reactivity Playground',
    description: 'Click to boot the in-browser Vite + Vue 3 environment.',
    buttonLabel: 'Launch Playground',
    theme: 'dark',
  },
  autoResize: { minHeight: 360, maxHeight: 1400 },
});
```

---

## 3. URL Parameters & Stateless Sharing

### Parse & Build `/embed/:id` URLs

```ts
import {
  buildEmbedUrl,
  parseEmbedUrlParams,
  buildOpenInPrismVueUrl,
} from '@prismvue/embed-sdk';

const url = buildEmbedUrl(
  'vue-reactivity',
  {
    view: 'split',
    file: 'src/App.vue',
    line: 12,
    highlight: [{ start: 10, end: 18 }],
    hideFiles: ['package.json', 'vite.config.ts'],
    initialTabs: ['src/App.vue', 'src/useCounter.ts'],
    theme: 'dark',
    readonly: true,
    autorun: 'preview',
    tokens: { accent: '#42b883' },
  },
  'https://prismvue.dev'
);

const parsed = parseEmbedUrlParams(url);

// "Open in PrismVue" full IDE button link
const ideUrl = buildOpenInPrismVueUrl({
  projectId: 'vue-reactivity',
  file: 'src/App.vue',
  line: 12,
  fork: true,
});
```

### Stateless URL Sharing (LZ-Compressed URL-Safe Payload)

Share small playgrounds without backend storage:

```ts
import {
  encodeStatelessProject,
  decodeStatelessProject,
  buildStatelessEmbedUrl,
  extractStatelessProjectFromUrl,
} from '@prismvue/embed-sdk';

const embedUrl = buildStatelessEmbedUrl(
  {
    title: 'Quick Demo',
    files: {
      'src/App.vue': '<script setup>const msg = "Hi"</script><template>{{ msg }}</template>',
    },
    activeFile: 'src/App.vue',
  },
  'https://prismvue.dev',
  { view: 'split', theme: 'dark' }
);

const restored = extractStatelessProjectFromUrl(embedUrl);
```

---

## 4. Vue 3 & VitePress Integration

### `<PrismVueEmbed>` Component

```ts
// Direct registration (Options API compatible, no SFC compiler needed)
import { createApp } from 'vue';
import { PrismVueEmbedComponent } from '@prismvue/embed-sdk';

const app = createApp(App);
app.component('PrismVueEmbed', PrismVueEmbedComponent);
```

Or bind directly to your host app's `vue` runtime with `defineComponent` + `h`:

```ts
import * as vue from 'vue';
import { createPrismVueEmbedComponent } from '@prismvue/embed-sdk';

export const PrismVueEmbed = createPrismVueEmbedComponent(vue);
```

```html
<PrismVueEmbed
  project-id="vue-reactivity"
  view="split"
  theme="dark"
  highlight="10-18"
  :lazy="true"
  :auto-resize="true"
  height="520px"
  @ready="onReady"
  @test-complete="onTests"
/>
```

### VitePress Markdown Plugin (` ```vue prismvue `)

In `.vitepress/config.ts`:

```ts
import { defineConfig } from 'vitepress';
import { vitepressPrismVuePlugin } from '@prismvue/embed-sdk';

export default defineConfig({
  markdown: {
    config(md) {
      vitepressPrismVuePlugin(md, {
        baseUrl: 'https://prismvue.dev',
        defaultView: 'split',
        defaultHeight: '480px',
        renderMode: 'vue-component', // or 'web-component' | 'iframe'
      });
    },
  },
});
```

Then in any Markdown doc:

````markdown
```vue prismvue view=split height=420px highlight=4-8
<script setup lang="ts">
import { ref } from 'vue';
const count = ref(0);
</script>

<template>
  <button @click="count++">Count is: {{ count }}</button>
</template>
```
````

---

## 5. Native Web Component (`<prismvue-embed>`)

Works in plain HTML, React, Astro, Docsify, Svelte, or any CMS:

```html
<script type="module">
  import { registerPrismVueWebComponent } from '@prismvue/embed-sdk';
  registerPrismVueWebComponent();
</script>

<prismvue-embed
  project-id="vue-counter"
  view="split"
  theme="dark"
  highlight="5-12"
  hide-files="package.json,vite.config.ts"
  height="540px"
  lazy
  auto-resize
></prismvue-embed>
```

Listen to custom events: `prismvue:ready`, `prismvue:change`, `prismvue:test-complete`, `prismvue:build-complete`, `prismvue:error`, `prismvue:resize`.

---

## 6. Interactive Tutorials, Solution Diff & Hidden Tests

```ts
import {
  TutorialController,
  computeSolutionDiff,
  mergeHiddenTests,
  evaluateChallengeSubmission,
} from '@prismvue/embed-sdk';

const tutorial = new TutorialController({
  title: 'Vue 3 Computed Properties',
  initialFiles: {
    'src/App.vue': '<script setup>\nconst count = ref(1);\n</script>',
  },
  steps: [
    {
      id: 'step-1',
      title: 'Create doubled computed',
      markdown: 'Use `computed()` to return `count.value * 2`.',
      targetFile: 'src/App.vue',
      requiredTests: ['doubles the count'],
      solutionFiles: {
        'src/App.vue':
          '<script setup>\nconst count = ref(1);\nconst doubled = computed(() => count.value * 2);\n</script>',
      },
      hiddenTests: {
        'tests/hidden.spec.ts': '/* instructor-only grading tests */',
      },
    },
  ],
});

// Show visual line diff against solution
const diff = tutorial.showSolution('src/App.vue');
console.log(diff.files[0]?.unified);

// Reset student code back to initial state
tutorial.resetToInitialState('step');

// Validate step using Vitest TestResult
const validation = tutorial.validateStepWithTestResult(vitestResult);
if (validation.canAdvance) {
  tutorial.nextStep();
}
```

---

## 7. Security (`allowedOrigins`) & Embed Code Generator

```ts
import {
  OriginGuard,
  isOriginAllowed,
  generateEmbedCode,
  generateAllEmbedSnippets,
} from '@prismvue/embed-sdk';

// Strict origin validation (exact + subdomain wildcard, fail-closed)
const guard = new OriginGuard([
  'https://lms.university.edu',
  'https://*.course-platform.com',
]);

guard.isAllowed('https://vue.course-platform.com'); // true
guard.isAllowed('https://evil-course-platform.com'); // false

// Generate copy-pasteable embed snippets
const snippets = generateAllEmbedSnippets({
  projectId: 'vue-counter',
  params: { view: 'split', theme: 'dark', highlight: [{ start: 10, end: 18 }] },
  lazy: true,
});
```
