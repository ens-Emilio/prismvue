import { describe, expect, it } from 'vitest';
import {
  TEMPLATE_CATALOG,
  getTemplateById,
  searchTemplates,
  getTemplateFilePreview,
  exportWorkspaceAsCustomTemplate,
  importCustomTemplate,
} from '../index';

describe('templates/catalog (F226-F231)', () => {
  it('includes all required Core, UI Kits, Animation & Viz, and Forms & State templates (F226-F229)', () => {
    const ids = TEMPLATE_CATALOG.map((t) => t.id);

    // Core (F226)
    expect(ids).toEqual(
      expect.arrayContaining([
        'vue3-blank',
        'vue3-typescript',
        'vue3-pinia-router',
        'vue3-tailwind',
        'vue3-vitest',
      ])
    );

    // UI Kits (F227)
    expect(ids).toEqual(
      expect.arrayContaining([
        'ui-primevue',
        'ui-vuetify',
        'ui-element-plus',
        'ui-naive-ui',
        'ui-shadcn-vue',
        'ui-reka-ui',
      ])
    );

    // Animation & Viz (F228)
    expect(ids).toEqual(
      expect.arrayContaining([
        'viz-vueuse',
        'viz-motion-gsap',
        'viz-charts',
        'viz-tresjs',
      ])
    );

    // Forms & State (F229)
    expect(ids).toEqual(
      expect.arrayContaining([
        'forms-veevalidate-zod',
        'state-tanstack-query',
      ])
    );

    // Every template has valid runnable files and dependencies
    for (const template of TEMPLATE_CATALOG) {
      expect(template.name.length).toBeGreaterThan(0);
      expect(template.description.length).toBeGreaterThan(0);
      expect(template.tags.length).toBeGreaterThan(0);
      expect(template.dependencies.vue).toBeDefined();
      expect(template.files['/package.json']).toBeDefined();
      expect(template.files['/index.html']).toBeDefined();
      expect(template.files['/src/main.ts']).toBeDefined();
      expect(template.files[template.entryFile]).toBeDefined();
    }
  });

  it('searches templates by query, category, and tags (F230)', () => {
    const uiKits = searchTemplates('', 'ui-kits');
    expect(uiKits).toHaveLength(6);

    const zodMatches = searchTemplates('zod', 'forms-state');
    expect(zodMatches.map((t) => t.id)).toEqual(['forms-veevalidate-zod']);

    const tagFiltered = searchTemplates('', 'all', ['vue', 'vitest']);
    expect(tagFiltered.map((t) => t.id)).toEqual(['vue3-vitest']);

    const depSearch = searchTemplates('gsap');
    expect(depSearch.map((t) => t.id)).toEqual(['viz-motion-gsap']);
  });

  it('generates structured file previews with entry file first and truncation (F230)', () => {
    const template = getTemplateById('vue3-pinia-router');
    expect(template).toBeDefined();

    const preview = getTemplateFilePreview(template!, 5);
    expect(preview.templateId).toBe('vue3-pinia-router');
    expect(preview.totalFiles).toBe(Object.keys(template!.files).length);
    expect(preview.files[0]?.path).toBe('/src/App.vue');
    expect(preview.files[0]?.isEntry).toBe(true);
    expect(preview.files[0]?.language).toBe('vue');
    expect(preview.files.some((f) => f.truncated)).toBe(true);
  });

  it('exports workspace as custom template JSON and imports it back cleanly (F231)', () => {
    const json = exportWorkspaceAsCustomTemplate(
      {
        files: {
          'package.json': JSON.stringify({
            name: 'my-kit',
            dependencies: { vue: '^3.5.13', '@vueuse/core': '^11.0.0' },
          }),
          'src/App.vue': '<template><h1>Custom Starter</h1></template>',
          'src/main.ts': 'import { createApp } from "vue";',
        },
      },
      {
        name: 'My Design System Starter',
        description: 'Internal Vue 3 kit',
        tags: ['design-system', 'internal'],
        author: 'PrismVue Team',
      }
    );

    const imported = importCustomTemplate(json);
    expect(imported.id).toBe('custom-my-design-system-starter');
    expect(imported.name).toBe('My Design System Starter');
    expect(imported.category).toBe('custom');
    expect(imported.tags).toEqual(expect.arrayContaining(['custom', 'design-system', 'internal']));
    expect(imported.dependencies['@vueuse/core']).toBe('^11.0.0');
    expect(imported.entryFile).toBe('/src/App.vue');
    expect(imported.files['/src/App.vue']).toContain('Custom Starter');
  });

  it('rejects invalid JSON or path traversal when importing custom templates (F231)', () => {
    expect(() => importCustomTemplate('{not-json')).toThrow(/Invalid custom template JSON/);
    expect(() =>
      importCustomTemplate(
        JSON.stringify({
          name: 'Bad Path',
          files: { '../etc/passwd': 'nope' },
        })
      )
    ).toThrow(/Invalid template file path/);
  });
});
