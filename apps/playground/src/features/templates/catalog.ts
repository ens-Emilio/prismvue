/**
 * Playground template gallery catalog, search/preview helpers,
 * and custom template JSON export/import.
 *
 * Covers: F226, F227, F228, F229, F230, F231.
 */

export type TemplateCategory =
  | 'core'
  | 'ui-kits'
  | 'animation-viz'
  | 'forms-state'
  | 'custom';

export interface PlaygroundTemplate {
  id: string;
  name: string;
  description: string;
  category: TemplateCategory;
  tags: string[];
  dependencies: Record<string, string>;
  devDependencies?: Record<string, string>;
  entryFile: string;
  files: Record<string, string>;
}

export interface TemplateFilePreviewEntry {
  path: string;
  language: string;
  lineCount: number;
  byteSize: number;
  preview: string;
  truncated: boolean;
  isEntry: boolean;
}

export interface TemplateFilePreview {
  templateId: string;
  templateName: string;
  entryFile: string;
  totalFiles: number;
  totalLines: number;
  files: TemplateFilePreviewEntry[];
}

export interface WorkspaceSnapshot {
  files: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  entryFile?: string;
}

export interface CustomTemplateExportMeta {
  id?: string;
  name: string;
  description?: string;
  tags?: string[];
  author?: string;
}

interface CustomTemplateEnvelope {
  schemaVersion: 1;
  exportedAt: string;
  author?: string;
  template: PlaygroundTemplate;
}

function makeBaseHtml(title: string): string {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
`;
}

function makePackageJson(
  name: string,
  dependencies: Record<string, string>,
  devDependencies: Record<string, string> = {}
): string {
  return JSON.stringify(
    {
      name,
      private: true,
      version: '0.1.0',
      type: 'module',
      scripts: {
        dev: 'vite',
        build: 'vite build',
        test: 'vitest run',
      },
      dependencies,
      devDependencies,
    },
    null,
    2
  );
}

// ---------------------------------------------------------------------------
// F226: Core Templates
// ---------------------------------------------------------------------------

const CORE_TEMPLATES: PlaygroundTemplate[] = [
  {
    id: 'vue3-blank',
    name: 'Vue 3 Blank',
    description: 'Minimal Vue 3 Composition API starter with <script setup> and reactive state.',
    category: 'core',
    tags: ['vue', 'starter', 'blank', 'composition-api'],
    dependencies: {
      vue: '^3.5.13',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson('vue3-blank', { vue: '^3.5.13' }),
      '/index.html': makeBaseHtml('Vue 3 Blank'),
      '/src/main.ts': `import { createApp } from 'vue';
import App from './App.vue';

createApp(App).mount('#app');
`,
      '/src/App.vue': `<script setup lang="ts">
import { ref } from 'vue';

const count = ref(0);
</script>

<template>
  <main class="container">
    <h1>Hello PrismVue</h1>
    <button type="button" @click="count++">Count is {{ count }}</button>
  </main>
</template>

<style scoped>
.container {
  font-family: system-ui, sans-serif;
  padding: 2rem;
  text-align: center;
}
</style>
`,
    },
  },
  {
    id: 'vue3-typescript',
    name: 'Vue + TypeScript',
    description: 'Strict TypeScript Vue 3 template with typed props, emits, and generic composables.',
    category: 'core',
    tags: ['vue', 'typescript', 'strict', 'composables'],
    dependencies: {
      vue: '^3.5.13',
    },
    devDependencies: {
      typescript: '^5.6.0',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson('vue3-typescript', { vue: '^3.5.13' }, { typescript: '^5.6.0' }),
      '/index.html': makeBaseHtml('Vue + TypeScript'),
      '/tsconfig.json': JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2022',
            module: 'ESNext',
            moduleResolution: 'bundler',
            strict: true,
          },
        },
        null,
        2
      ),
      '/src/main.ts': `import { createApp } from 'vue';
import App from './App.vue';

createApp(App).mount('#app');
`,
      '/src/composables/useCounter.ts': `import { computed, ref } from 'vue';

export function useCounter(initial = 0, step = 1) {
  const value = ref<number>(initial);
  const doubled = computed<number>(() => value.value * 2);
  const increment = () => {
    value.value += step;
  };
  return { value, doubled, increment };
}
`,
      '/src/App.vue': `<script setup lang="ts">
import { useCounter } from './composables/useCounter';

const { value, doubled, increment } = useCounter(1, 2);
</script>

<template>
  <section>
    <h1>Vue 3 + Strict TypeScript</h1>
    <p>Value: {{ value }} (Doubled: {{ doubled }})</p>
    <button @click="increment">+2</button>
  </section>
</template>
`,
    },
  },
  {
    id: 'vue3-pinia-router',
    name: 'Vue + Pinia + Router',
    description: 'Full SPA starter wired with Pinia store management and Vue Router 4.',
    category: 'core',
    tags: ['vue', 'pinia', 'vue-router', 'spa', 'state'],
    dependencies: {
      vue: '^3.5.13',
      pinia: '^2.2.6',
      'vue-router': '^4.4.5',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson('vue3-pinia-router', {
        vue: '^3.5.13',
        pinia: '^2.2.6',
        'vue-router': '^4.4.5',
      }),
      '/index.html': makeBaseHtml('Vue + Pinia + Router'),
      '/src/stores/counter.ts': `import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

export const useCounterStore = defineStore('counter', () => {
  const count = ref(0);
  const label = computed(() => \`Clicks: \${count.value}\`);
  function increment() {
    count.value += 1;
  }
  return { count, label, increment };
});
`,
      '/src/router/index.ts': `import { createRouter, createWebHashHistory } from 'vue-router';

const Home = { template: '<div><h2>Home Route</h2><p>Welcome to PrismVue SPA.</p></div>' };
const About = { template: '<div><h2>About Route</h2><p>Powered by Vue Router 4 + Pinia.</p></div>' };

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: Home },
    { path: '/about', component: About },
  ],
});
`,
      '/src/main.ts': `import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { router } from './router';
import App from './App.vue';

createApp(App).use(createPinia()).use(router).mount('#app');
`,
      '/src/App.vue': `<script setup lang="ts">
import { useCounterStore } from './stores/counter';

const counter = useCounterStore();
</script>

<template>
  <nav>
    <RouterLink to="/">Home</RouterLink> |
    <RouterLink to="/about">About</RouterLink>
  </nav>
  <button @click="counter.increment">{{ counter.label }}</button>
  <RouterView />
</template>
`,
    },
  },
  {
    id: 'vue3-tailwind',
    name: 'Vue + Tailwind',
    description: 'Vue 3 configured with Tailwind CSS v4 utility classes and dark mode support.',
    category: 'core',
    tags: ['vue', 'tailwind', 'css', 'styling'],
    dependencies: {
      vue: '^3.5.13',
      tailwindcss: '^4.0.0',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson('vue3-tailwind', {
        vue: '^3.5.13',
        tailwindcss: '^4.0.0',
      }),
      '/index.html': makeBaseHtml('Vue + Tailwind'),
      '/src/style.css': `@import "tailwindcss";
`,
      '/src/main.ts': `import { createApp } from 'vue';
import './style.css';
import App from './App.vue';

createApp(App).mount('#app');
`,
      '/src/App.vue': `<script setup lang="ts">
import { ref } from 'vue';

const active = ref(true);
</script>

<template>
  <main class="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
    <div class="rounded-2xl border border-slate-800 bg-slate-900/70 p-8 max-w-md w-full space-y-4">
      <h1 class="text-2xl font-bold tracking-tight">Vue 3 + Tailwind CSS</h1>
      <p class="text-slate-400">Utility-first styling with instant HMR.</p>
      <button
        class="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400"
        @click="active = !active"
      >
        Status: {{ active ? 'Active' : 'Paused' }}
      </button>
    </div>
  </main>
</template>
`,
    },
  },
  {
    id: 'vue3-vitest',
    name: 'Vue + Vitest',
    description: 'Test-driven Vue 3 project preloaded with Vitest and @vue/test-utils.',
    category: 'core',
    tags: ['vue', 'vitest', 'testing', 'tdd'],
    dependencies: {
      vue: '^3.5.13',
    },
    devDependencies: {
      vitest: '^2.1.0',
      '@vue/test-utils': '^2.4.6',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson(
        'vue3-vitest',
        { vue: '^3.5.13' },
        { vitest: '^2.1.0', '@vue/test-utils': '^2.4.6' }
      ),
      '/index.html': makeBaseHtml('Vue + Vitest'),
      '/src/main.ts': `import { createApp } from 'vue';
import App from './App.vue';

createApp(App).mount('#app');
`,
      '/src/App.vue': `<script setup lang="ts">
import { ref } from 'vue';

const count = ref(0);
</script>

<template>
  <div>
    <h1 data-test="heading">Vitest Ready</h1>
    <button data-test="inc" @click="count++">Count: {{ count }}</button>
  </div>
</template>
`,
      '/src/App.spec.ts': `import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import App from './App.vue';

describe('App.vue', () => {
  it('increments counter on button click', async () => {
    const wrapper = mount(App);
    expect(wrapper.get('[data-test="inc"]').text()).toContain('Count: 0');
    await wrapper.get('[data-test="inc"]').trigger('click');
    expect(wrapper.get('[data-test="inc"]').text()).toContain('Count: 1');
  });
});
`,
    },
  },
];

// ---------------------------------------------------------------------------
// F227: UI Kit Templates
// ---------------------------------------------------------------------------

const UI_KIT_TEMPLATES: PlaygroundTemplate[] = [
  {
    id: 'ui-primevue',
    name: 'PrimeVue',
    description: 'Enterprise Vue 3 UI suite powered by PrimeVue 4 and Aura theme preset.',
    category: 'ui-kits',
    tags: ['ui', 'primevue', 'components', 'design-system'],
    dependencies: {
      vue: '^3.5.13',
      primevue: '^4.2.0',
      '@primevue/themes': '^4.2.0',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson('ui-primevue', {
        vue: '^3.5.13',
        primevue: '^4.2.0',
        '@primevue/themes': '^4.2.0',
      }),
      '/index.html': makeBaseHtml('PrimeVue Starter'),
      '/src/main.ts': `import { createApp } from 'vue';
import PrimeVue from 'primevue/config';
import Aura from '@primevue/themes/aura';
import App from './App.vue';

createApp(App).use(PrimeVue, { theme: { preset: Aura } }).mount('#app');
`,
      '/src/App.vue': `<script setup lang="ts">
import { ref } from 'vue';
import Button from 'primevue/button';

const clicks = ref(0);
</script>

<template>
  <main style="padding: 2rem">
    <h1>PrimeVue 4 + Aura</h1>
    <Button :label="\`Clicked \${clicks} times\`" @click="clicks++" />
  </main>
</template>
`,
    },
  },
  {
    id: 'ui-vuetify',
    name: 'Vuetify',
    description: 'Material Design 3 component framework for Vue 3 with Vuetify.',
    category: 'ui-kits',
    tags: ['ui', 'vuetify', 'material', 'components'],
    dependencies: {
      vue: '^3.5.13',
      vuetify: '^3.7.0',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson('ui-vuetify', {
        vue: '^3.5.13',
        vuetify: '^3.7.0',
      }),
      '/index.html': makeBaseHtml('Vuetify Starter'),
      '/src/main.ts': `import { createApp } from 'vue';
import { createVuetify } from 'vuetify';
import * as components from 'vuetify/components';
import * as directives from 'vuetify/directives';
import 'vuetify/styles';
import App from './App.vue';

const vuetify = createVuetify({ components, directives });
createApp(App).use(vuetify).mount('#app');
`,
      '/src/App.vue': `<script setup lang="ts">
import { ref } from 'vue';

const rating = ref(4);
</script>

<template>
  <v-app>
    <v-main class="pa-6">
      <v-card title="Vuetify 3" subtitle="Material Design for Vue">
        <v-card-text>Current rating: {{ rating }} / 5</v-card-text>
        <v-card-actions>
          <v-btn color="primary" @click="rating = (rating % 5) + 1">Cycle Rating</v-btn>
        </v-card-actions>
      </v-card>
    </v-main>
  </v-app>
</template>
`,
    },
  },
  {
    id: 'ui-element-plus',
    name: 'Element Plus',
    description: 'Vue 3 desktop component library with Element Plus.',
    category: 'ui-kits',
    tags: ['ui', 'element-plus', 'components', 'admin'],
    dependencies: {
      vue: '^3.5.13',
      'element-plus': '^2.8.0',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson('ui-element-plus', {
        vue: '^3.5.13',
        'element-plus': '^2.8.0',
      }),
      '/index.html': makeBaseHtml('Element Plus Starter'),
      '/src/main.ts': `import { createApp } from 'vue';
import ElementPlus from 'element-plus';
import 'element-plus/dist/index.css';
import App from './App.vue';

createApp(App).use(ElementPlus).mount('#app');
`,
      '/src/App.vue': `<script setup lang="ts">
import { ref } from 'vue';

const name = ref('PrismVue');
</script>

<template>
  <div style="padding: 2rem; max-width: 420px">
    <el-card header="Element Plus">
      <el-input v-model="name" placeholder="Project name" />
      <el-button type="primary" style="margin-top: 12px">Hello {{ name }}</el-button>
    </el-card>
  </div>
</template>
`,
    },
  },
  {
    id: 'ui-naive-ui',
    name: 'Naive UI',
    description: 'TypeScript-first customizable Vue 3 component library with Naive UI.',
    category: 'ui-kits',
    tags: ['ui', 'naive-ui', 'typescript', 'components'],
    dependencies: {
      vue: '^3.5.13',
      'naive-ui': '^2.40.0',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson('ui-naive-ui', {
        vue: '^3.5.13',
        'naive-ui': '^2.40.0',
      }),
      '/index.html': makeBaseHtml('Naive UI Starter'),
      '/src/main.ts': `import { createApp } from 'vue';
import App from './App.vue';

createApp(App).mount('#app');
`,
      '/src/App.vue': `<script setup lang="ts">
import { ref } from 'vue';
import { NButton, NCard, NSpace } from 'naive-ui';

const count = ref(0);
</script>

<template>
  <n-space vertical style="padding: 2rem">
    <n-card title="Naive UI">
      <n-button type="primary" @click="count++">Clicks: {{ count }}</n-button>
    </n-card>
  </n-space>
</template>
`,
    },
  },
  {
    id: 'ui-shadcn-vue',
    name: 'Shadcn-Vue',
    description: 'Accessible, copy-paste Vue 3 primitives styled with Tailwind and class-variance-authority.',
    category: 'ui-kits',
    tags: ['ui', 'shadcn-vue', 'tailwind', 'radix', 'accessible'],
    dependencies: {
      vue: '^3.5.13',
      'reka-ui': '^2.0.0',
      'class-variance-authority': '^0.7.1',
      clsx: '^2.1.1',
      'tailwind-merge': '^2.5.4',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson('ui-shadcn-vue', {
        vue: '^3.5.13',
        'reka-ui': '^2.0.0',
        'class-variance-authority': '^0.7.1',
        clsx: '^2.1.1',
        'tailwind-merge': '^2.5.4',
      }),
      '/index.html': makeBaseHtml('Shadcn-Vue Starter'),
      '/src/main.ts': `import { createApp } from 'vue';
import App from './App.vue';

createApp(App).mount('#app');
`,
      '/src/components/UiButton.vue': `<script setup lang="ts">
import { cva } from 'class-variance-authority';

const props = withDefaults(
  defineProps<{ variant?: 'default' | 'outline' }>(),
  { variant: 'default' }
);

const buttonVariants = cva(
  'inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-zinc-900 text-white hover:bg-zinc-800',
        outline: 'border border-zinc-300 bg-transparent hover:bg-zinc-100',
      },
    },
  }
);
</script>

<template>
  <button :class="buttonVariants({ variant: props.variant })">
    <slot />
  </button>
</template>
`,
      '/src/App.vue': `<script setup lang="ts">
import { ref } from 'vue';
import UiButton from './components/UiButton.vue';

const saved = ref(false);
</script>

<template>
  <main style="padding: 2rem">
    <h1>Shadcn-Vue Pattern</h1>
    <UiButton @click="saved = !saved">{{ saved ? 'Saved' : 'Save Changes' }}</UiButton>
  </main>
</template>
`,
    },
  },
  {
    id: 'ui-reka-ui',
    name: 'Reka UI',
    description: 'Unstyled, WAI-ARIA compliant headless Vue 3 primitives with Reka UI.',
    category: 'ui-kits',
    tags: ['ui', 'reka-ui', 'headless', 'a11y', 'primitives'],
    dependencies: {
      vue: '^3.5.13',
      'reka-ui': '^2.0.0',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson('ui-reka-ui', {
        vue: '^3.5.13',
        'reka-ui': '^2.0.0',
      }),
      '/index.html': makeBaseHtml('Reka UI Starter'),
      '/src/main.ts': `import { createApp } from 'vue';
import App from './App.vue';

createApp(App).mount('#app');
`,
      '/src/App.vue': `<script setup lang="ts">
import { ref } from 'vue';
import { SwitchRoot, SwitchThumb } from 'reka-ui';

const enabled = ref(true);
</script>

<template>
  <main style="padding: 2rem">
    <h1>Reka UI Headless Switch</h1>
    <SwitchRoot v-model="enabled" aria-label="Toggle notifications">
      <SwitchThumb />
    </SwitchRoot>
    <p>Notifications: {{ enabled ? 'Enabled' : 'Disabled' }}</p>
  </main>
</template>
`,
    },
  },
];

// ---------------------------------------------------------------------------
// F228: Animation & Visualization Templates
// ---------------------------------------------------------------------------

const ANIMATION_VIZ_TEMPLATES: PlaygroundTemplate[] = [
  {
    id: 'viz-vueuse',
    name: 'VueUse',
    description: 'Collection of essential Vue Composition utilities powered by @vueuse/core.',
    category: 'animation-viz',
    tags: ['vueuse', 'composables', 'reactivity', 'sensors'],
    dependencies: {
      vue: '^3.5.13',
      '@vueuse/core': '^11.2.0',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson('viz-vueuse', {
        vue: '^3.5.13',
        '@vueuse/core': '^11.2.0',
      }),
      '/index.html': makeBaseHtml('VueUse Starter'),
      '/src/main.ts': `import { createApp } from 'vue';
import App from './App.vue';

createApp(App).mount('#app');
`,
      '/src/App.vue': `<script setup lang="ts">
import { useMouse, usePreferredDark } from '@vueuse/core';

const { x, y } = useMouse();
const isDark = usePreferredDark();
</script>

<template>
  <main style="padding: 2rem">
    <h1>VueUse Sensors</h1>
    <p>Mouse position: ({{ x }}, {{ y }})</p>
    <p>Prefers dark mode: {{ isDark }}</p>
  </main>
</template>
`,
    },
  },
  {
    id: 'viz-motion-gsap',
    name: 'Motion / GSAP',
    description: 'High-frame-rate Vue 3 animations combining GSAP timelines and reactive triggers.',
    category: 'animation-viz',
    tags: ['animation', 'gsap', 'motion', 'timeline'],
    dependencies: {
      vue: '^3.5.13',
      gsap: '^3.12.5',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson('viz-motion-gsap', {
        vue: '^3.5.13',
        gsap: '^3.12.5',
      }),
      '/index.html': makeBaseHtml('Motion / GSAP Starter'),
      '/src/main.ts': `import { createApp } from 'vue';
import App from './App.vue';

createApp(App).mount('#app');
`,
      '/src/App.vue': `<script setup lang="ts">
import { ref } from 'vue';
import gsap from 'gsap';

const boxRef = ref<HTMLElement | null>(null);

function animateBox() {
  if (!boxRef.value) return;
  gsap.fromTo(boxRef.value, { x: 0, rotate: 0 }, { x: 160, rotate: 360, duration: 0.8, ease: 'power2.out' });
}
</script>

<template>
  <main style="padding: 2rem">
    <h1>GSAP Motion Demo</h1>
    <div ref="boxRef" style="width: 64px; height: 64px; border-radius: 12px; background: #10b981; margin-bottom: 1rem" />
    <button @click="animateBox">Play Animation</button>
  </main>
</template>
`,
    },
  },
  {
    id: 'viz-charts',
    name: 'Chart.js / ECharts',
    description: 'Interactive data visualization starter with Chart.js and ECharts support.',
    category: 'animation-viz',
    tags: ['charts', 'chart.js', 'echarts', 'visualization', 'data'],
    dependencies: {
      vue: '^3.5.13',
      'chart.js': '^4.4.6',
      echarts: '^5.5.1',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson('viz-charts', {
        vue: '^3.5.13',
        'chart.js': '^4.4.6',
        echarts: '^5.5.1',
      }),
      '/index.html': makeBaseHtml('Chart.js / ECharts Starter'),
      '/src/main.ts': `import { createApp } from 'vue';
import App from './App.vue';

createApp(App).mount('#app');
`,
      '/src/App.vue': `<script setup lang="ts">
import { onMounted, ref } from 'vue';
import Chart from 'chart.js/auto';

const canvasRef = ref<HTMLCanvasElement | null>(null);

onMounted(() => {
  if (!canvasRef.value) return;
  new Chart(canvasRef.value, {
    type: 'bar',
    data: {
      labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      datasets: [{ label: 'HMR Speed (ms)', data: [18, 14, 12, 15, 11] }],
    },
  });
});
</script>

<template>
  <main style="padding: 2rem; max-width: 600px">
    <h1>Chart.js Telemetry</h1>
    <canvas ref="canvasRef" />
  </main>
</template>
`,
    },
  },
  {
    id: 'viz-tresjs',
    name: 'TresJS',
    description: 'Declarative Three.js 3D scenes built with Vue 3 components via TresJS.',
    category: 'animation-viz',
    tags: ['3d', 'tresjs', 'threejs', 'webgl'],
    dependencies: {
      vue: '^3.5.13',
      three: '^0.170.0',
      '@tresjs/core': '^4.3.0',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson('viz-tresjs', {
        vue: '^3.5.13',
        three: '^0.170.0',
        '@tresjs/core': '^4.3.0',
      }),
      '/index.html': makeBaseHtml('TresJS 3D Starter'),
      '/src/main.ts': `import { createApp } from 'vue';
import App from './App.vue';

createApp(App).mount('#app');
`,
      '/src/App.vue': `<script setup lang="ts">
import { TresCanvas } from '@tresjs/core';
</script>

<template>
  <div style="width: 100%; height: 420px">
    <TresCanvas clear-color="#0f172a">
      <TresPerspectiveCamera :position="[3, 3, 3]" :look-at="[0, 0, 0]" />
      <TresMesh>
        <TresTorusGeometry :args="[1, 0.35, 16, 64]" />
        <TresMeshNormalMaterial />
      </TresMesh>
      <TresAmbientLight :intensity="1" />
    </TresCanvas>
  </div>
</template>
`,
    },
  },
];

// ---------------------------------------------------------------------------
// F229: Forms & State Templates
// ---------------------------------------------------------------------------

const FORMS_STATE_TEMPLATES: PlaygroundTemplate[] = [
  {
    id: 'forms-veevalidate-zod',
    name: 'VeeValidate + Zod',
    description: 'Type-safe Vue 3 form validation using VeeValidate 4 and Zod schemas.',
    category: 'forms-state',
    tags: ['forms', 'vee-validate', 'zod', 'validation', 'typescript'],
    dependencies: {
      vue: '^3.5.13',
      'vee-validate': '^4.14.0',
      '@vee-validate/zod': '^4.14.0',
      zod: '^3.23.8',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson('forms-veevalidate-zod', {
        vue: '^3.5.13',
        'vee-validate': '^4.14.0',
        '@vee-validate/zod': '^4.14.0',
        zod: '^3.23.8',
      }),
      '/index.html': makeBaseHtml('VeeValidate + Zod'),
      '/src/main.ts': `import { createApp } from 'vue';
import App from './App.vue';

createApp(App).mount('#app');
`,
      '/src/App.vue': `<script setup lang="ts">
import { useForm } from 'vee-validate';
import { toTypedSchema } from '@vee-validate/zod';
import { z } from 'zod';

const schema = toTypedSchema(
  z.object({
    email: z.string().email('Enter a valid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
  })
);

const { defineField, errors, handleSubmit } = useForm({ validationSchema: schema });
const [email, emailAttrs] = defineField('email');
const [password, passwordAttrs] = defineField('password');

const onSubmit = handleSubmit((values) => {
  console.log('Validated form payload:', values);
});
</script>

<template>
  <form style="padding: 2rem; display: grid; gap: 0.75rem; max-width: 360px" @submit.prevent="onSubmit">
    <h1>VeeValidate + Zod</h1>
    <input v-model="email" v-bind="emailAttrs" type="email" placeholder="Email" />
    <small v-if="errors.email" style="color: #ef4444">{{ errors.email }}</small>
    <input v-model="password" v-bind="passwordAttrs" type="password" placeholder="Password" />
    <small v-if="errors.password" style="color: #ef4444">{{ errors.password }}</small>
    <button type="submit">Sign In</button>
  </form>
</template>
`,
    },
  },
  {
    id: 'state-tanstack-query',
    name: 'TanStack Query (Vue Query)',
    description: 'Async server-state caching, background refetching, and mutations with @tanstack/vue-query.',
    category: 'forms-state',
    tags: ['state', 'tanstack-query', 'vue-query', 'async', 'cache'],
    dependencies: {
      vue: '^3.5.13',
      '@tanstack/vue-query': '^5.60.0',
    },
    entryFile: '/src/App.vue',
    files: {
      '/package.json': makePackageJson('state-tanstack-query', {
        vue: '^3.5.13',
        '@tanstack/vue-query': '^5.60.0',
      }),
      '/index.html': makeBaseHtml('TanStack Query (Vue Query)'),
      '/src/main.ts': `import { createApp } from 'vue';
import { VueQueryPlugin } from '@tanstack/vue-query';
import App from './App.vue';

createApp(App).use(VueQueryPlugin).mount('#app');
`,
      '/src/App.vue': `<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';

const { data, isPending, refetch } = useQuery({
  queryKey: ['repos', 'prismvue'],
  queryFn: async () => ({
    name: 'PrismVue',
    stars: 4200,
    updatedAt: new Date().toISOString(),
  }),
});
</script>

<template>
  <main style="padding: 2rem">
    <h1>TanStack Vue Query</h1>
    <p v-if="isPending">Loading...</p>
    <pre v-else>{{ data }}</pre>
    <button @click="() => refetch()">Refetch</button>
  </main>
</template>
`,
    },
  },
];

export const TEMPLATE_CATALOG: readonly PlaygroundTemplate[] = [
  ...CORE_TEMPLATES,
  ...UI_KIT_TEMPLATES,
  ...ANIMATION_VIZ_TEMPLATES,
  ...FORMS_STATE_TEMPLATES,
];

export function getTemplateById(
  id: string,
  catalog: readonly PlaygroundTemplate[] = TEMPLATE_CATALOG
): PlaygroundTemplate | undefined {
  return catalog.find((t) => t.id === id);
}

// ---------------------------------------------------------------------------
// F230: searchTemplates & getTemplateFilePreview
// ---------------------------------------------------------------------------

export function searchTemplates(
  query = '',
  category: TemplateCategory | 'all' = 'all',
  tags: string[] = [],
  catalog: readonly PlaygroundTemplate[] = TEMPLATE_CATALOG
): PlaygroundTemplate[] {
  const normalizedQuery = query.trim().toLowerCase();
  const normalizedTags = tags
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length > 0);

  return catalog.filter((template) => {
    if (category !== 'all' && template.category !== category) {
      return false;
    }

    if (normalizedTags.length > 0) {
      const templateTagSet = new Set(template.tags.map((t) => t.toLowerCase()));
      const hasAllTags = normalizedTags.every((tag) => templateTagSet.has(tag));
      if (!hasAllTags) {
        return false;
      }
    }

    if (!normalizedQuery) {
      return true;
    }

    const haystack = [
      template.id,
      template.name,
      template.description,
      template.category,
      ...template.tags,
      ...Object.keys(template.dependencies),
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(normalizedQuery);
  });
}

function inferLanguageFromPath(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.vue')) return 'vue';
  if (lower.endsWith('.ts') || lower.endsWith('.mts')) return 'typescript';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'javascript';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.html')) return 'html';
  if (lower.endsWith('.css') || lower.endsWith('.scss')) return 'css';
  if (lower.endsWith('.md')) return 'markdown';
  return 'plaintext';
}

export function getTemplateFilePreview(
  template: PlaygroundTemplate,
  maxLinesPerFile = 20
): TemplateFilePreview {
  const sortedPaths = Object.keys(template.files).sort((a, b) => {
    if (a === template.entryFile) return -1;
    if (b === template.entryFile) return 1;
    return a.localeCompare(b);
  });

  let totalLines = 0;
  const files: TemplateFilePreviewEntry[] = sortedPaths.map((path) => {
    const content = template.files[path] ?? '';
    const lines = content.split(/\r?\n/);
    const lineCount = lines.length;
    totalLines += lineCount;

    const truncated = lineCount > maxLinesPerFile;
    const preview = truncated
      ? `${lines.slice(0, maxLinesPerFile).join('\n')}\n// ... (${lineCount - maxLinesPerFile} more lines)`
      : content;

    return {
      path,
      language: inferLanguageFromPath(path),
      lineCount,
      byteSize: new TextEncoder().encode(content).byteLength,
      preview,
      truncated,
      isEntry: path === template.entryFile,
    };
  });

  return {
    templateId: template.id,
    templateName: template.name,
    entryFile: template.entryFile,
    totalFiles: files.length,
    totalLines,
    files,
  };
}

// ---------------------------------------------------------------------------
// F231: exportWorkspaceAsCustomTemplate & importCustomTemplate
// ---------------------------------------------------------------------------

function slugifyTemplateId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug ? `custom-${slug}` : `custom-template-${Date.now().toString(36)}`;
}

function normalizeVirtualPath(path: string): string {
  const normalized = path.replace(/\\/g, '/').trim();
  if (!normalized || normalized.includes('..')) {
    throw new Error(`Invalid template file path: "${path}"`);
  }
  return normalized.startsWith('/') ? normalized : `/${normalized}`;
}

export function exportWorkspaceAsCustomTemplate(
  workspace: WorkspaceSnapshot,
  meta: CustomTemplateExportMeta
): string {
  const name = meta.name.trim();
  if (!name) {
    throw new Error('Custom template name is required.');
  }

  const normalizedFiles: Record<string, string> = {};
  for (const [rawPath, content] of Object.entries(workspace.files)) {
    const safePath = normalizeVirtualPath(rawPath);
    normalizedFiles[safePath] = content;
  }

  if (Object.keys(normalizedFiles).length === 0) {
    throw new Error('Cannot export an empty workspace as a template.');
  }

  // Extract dependencies from /package.json if not explicitly supplied
  let dependencies = workspace.dependencies ? { ...workspace.dependencies } : {};
  let devDependencies = workspace.devDependencies ? { ...workspace.devDependencies } : undefined;

  if (Object.keys(dependencies).length === 0 && normalizedFiles['/package.json']) {
    try {
      const pkg = JSON.parse(normalizedFiles['/package.json']) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      if (pkg.dependencies && typeof pkg.dependencies === 'object') {
        dependencies = { ...pkg.dependencies };
      }
      if (!devDependencies && pkg.devDependencies && typeof pkg.devDependencies === 'object') {
        devDependencies = { ...pkg.devDependencies };
      }
    } catch {
      // Ignore malformed package.json during export
    }
  }

  const filePaths = Object.keys(normalizedFiles);
  const entryFile = workspace.entryFile
    ? normalizeVirtualPath(workspace.entryFile)
    : normalizedFiles['/src/App.vue']
      ? '/src/App.vue'
      : (filePaths[0] ?? '/src/App.vue');

  const template: PlaygroundTemplate = {
    id: meta.id?.trim() || slugifyTemplateId(name),
    name,
    description: meta.description?.trim() || `Custom workspace template: ${name}`,
    category: 'custom',
    tags: Array.from(new Set(['custom', ...(meta.tags ?? []).map((t) => t.trim()).filter(Boolean)])),
    dependencies,
    ...(devDependencies ? { devDependencies } : {}),
    entryFile,
    files: normalizedFiles,
  };

  const envelope: CustomTemplateEnvelope = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    ...(meta.author ? { author: meta.author } : {}),
    template,
  };

  return JSON.stringify(envelope, null, 2);
}

export function importCustomTemplate(json: string): PlaygroundTemplate {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    throw new Error(
      `Invalid custom template JSON: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Custom template JSON must be an object.');
  }

  const record = parsed as Record<string, unknown>;
  const rawTemplate =
    'template' in record && record.template && typeof record.template === 'object'
      ? (record.template as Record<string, unknown>)
      : record;

  if (typeof rawTemplate.name !== 'string' || !rawTemplate.name.trim()) {
    throw new Error('Custom template is missing a valid "name" field.');
  }

  if (!rawTemplate.files || typeof rawTemplate.files !== 'object' || Array.isArray(rawTemplate.files)) {
    throw new Error('Custom template is missing a valid "files" map.');
  }

  const files: Record<string, string> = {};
  for (const [rawPath, rawContent] of Object.entries(rawTemplate.files as Record<string, unknown>)) {
    if (typeof rawContent !== 'string') {
      throw new Error(`File "${rawPath}" content must be a string.`);
    }
    files[normalizeVirtualPath(rawPath)] = rawContent;
  }

  if (Object.keys(files).length === 0) {
    throw new Error('Custom template must contain at least one file.');
  }

  const dependencies: Record<string, string> = {};
  if (rawTemplate.dependencies && typeof rawTemplate.dependencies === 'object') {
    for (const [pkg, ver] of Object.entries(rawTemplate.dependencies as Record<string, unknown>)) {
      if (typeof ver === 'string') {
        dependencies[pkg] = ver;
      }
    }
  }

  const tags = Array.isArray(rawTemplate.tags)
    ? rawTemplate.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : ['custom'];

  const entryFile =
    typeof rawTemplate.entryFile === 'string' && rawTemplate.entryFile.trim()
      ? normalizeVirtualPath(rawTemplate.entryFile)
      : files['/src/App.vue']
        ? '/src/App.vue'
        : (Object.keys(files)[0] ?? '/src/App.vue');

  return {
    id:
      typeof rawTemplate.id === 'string' && rawTemplate.id.trim()
        ? rawTemplate.id.trim()
        : slugifyTemplateId(rawTemplate.name),
    name: rawTemplate.name.trim(),
    description:
      typeof rawTemplate.description === 'string'
        ? rawTemplate.description.trim()
        : `Imported custom template: ${rawTemplate.name.trim()}`,
    category: 'custom',
    tags: tags.includes('custom') ? tags : ['custom', ...tags],
    dependencies,
    entryFile,
    files,
  };
}
