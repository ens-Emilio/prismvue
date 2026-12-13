/**
 * Code generators, SFC refactoring utilities, icon catalog search,
 * regex/JSON developer utilities, and snippet importers (F141–F148).
 */

export interface ComponentPropSpec {
  name: string;
  type?: string;
  required?: boolean;
  defaultValue?: string;
}

export interface ComponentEmitSpec {
  name: string;
  payloadType?: string;
}

export interface GenerateVueComponentOptions {
  name: string;
  scriptSetup?: boolean;
  lang?: 'ts' | 'js';
  styleLang?: 'css' | 'scss';
  scoped?: boolean;
  props?: ComponentPropSpec[];
  emits?: ComponentEmitSpec[];
  directory?: string;
}

export interface GeneratedFileResult {
  fileName: string;
  path: string;
  content: string;
}

export interface GeneratePiniaStoreOptions {
  name: string;
  style?: 'setup' | 'options';
  lang?: 'ts' | 'js';
  stateFields?: Array<{ name: string; type?: string; initialValue: string }>;
  includeTest?: boolean;
  directory?: string;
}

export interface GeneratedPiniaStoreResult {
  storeFile: GeneratedFileResult;
  testFile?: GeneratedFileResult;
}

export interface GenerateVueComposableOptions {
  name: string;
  lang?: 'ts' | 'js';
  initialStateName?: string;
  initialStateType?: string;
  initialStateValue?: string;
  directory?: string;
}

export interface OptionsMigrationResult {
  code: string;
  migratedSections: string[];
  warnings: string[];
}

export interface ExtractComponentResult {
  updatedParentCode: string;
  extractedComponent: GeneratedFileResult;
  inferredProps: string[];
}

export type IconLibrary = 'lucide' | 'heroicons';

export interface IconCatalogEntry {
  name: string;
  componentName: string;
  library: IconLibrary;
  category: string;
  tags: string[];
  importPackage: string;
}

export interface RegexMatchDetail {
  match: string;
  index: number;
  groups: string[];
  namedGroups?: Record<string, string>;
}

export interface RegexTestResult {
  valid: boolean;
  pattern: string;
  flags: string;
  matches: RegexMatchDetail[];
  error?: string;
}

export interface JsonFormatResult {
  valid: boolean;
  formatted?: string;
  minified?: string;
  error?: string;
  errorLine?: number;
  errorColumn?: number;
  stats?: {
    keys: number;
    maxDepth: number;
    sizeBytes: number;
  };
}

export interface CodeSnippet {
  id: string;
  name: string;
  prefix: string;
  body: string[];
  description?: string;
  scope?: string;
}

export interface SnippetImportResult {
  snippets: CodeSnippet[];
  errors: string[];
}

function toPascalCase(input: string): string {
  const cleaned = input
    .replace(/\.vue$/i, '')
    .replace(/\.(ts|js)$/i, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim();
  if (!cleaned) return 'UnnamedComponent';
  return cleaned
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function toCamelCase(input: string): string {
  const pascal = toPascalCase(input);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

function toKebabCase(input: string): string {
  return toPascalCase(input)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();
}

function joinDir(dir: string, fileName: string): string {
  const normalized = dir.replace(/^\/+|\/+$/g, '');
  return normalized ? `${normalized}/${fileName}` : fileName;
}

/**
 * F141: Generates a Vue 3 Single File Component (<script setup> or classic <script>,
 * TS/JS, CSS/SCSS/scoped, props, emits).
 */
export function generateVueComponent(
  options: GenerateVueComponentOptions
): GeneratedFileResult {
  const componentName = toPascalCase(options.name);
  const kebabName = toKebabCase(componentName);
  const scriptSetup = options.scriptSetup ?? true;
  const lang = options.lang ?? 'ts';
  const styleLang = options.styleLang ?? 'css';
  const scoped = options.scoped ?? true;
  const props = options.props ?? [];
  const emits = options.emits ?? [];
  const directory = options.directory ?? 'src/components';

  const scriptAttrs: string[] = [];
  if (scriptSetup) scriptAttrs.push('setup');
  if (lang === 'ts') scriptAttrs.push('lang="ts"');
  const scriptOpen = `<script${scriptAttrs.length ? ' ' + scriptAttrs.join(' ') : ''}>`;

  const scriptLines: string[] = [];
  if (scriptSetup) {
    if (props.length > 0) {
      const hasDefaults = props.some((p) => p.defaultValue !== undefined);
      if (lang === 'ts') {
        const propsInterface = props
          .map((p) => `  ${p.name}${p.required === false || p.defaultValue !== undefined ? '?' : ''}: ${p.type ?? 'string'};`)
          .join('\n');
        if (hasDefaults) {
          const defaultsBody = props
            .filter((p) => p.defaultValue !== undefined)
            .map((p) => `  ${p.name}: ${p.defaultValue},`)
            .join('\n');
          scriptLines.push(
            `const props = withDefaults(defineProps<{\n${propsInterface}\n}>(), {\n${defaultsBody}\n});`
          );
        } else {
          scriptLines.push(`const props = defineProps<{\n${propsInterface}\n}>();`);
        }
      } else {
        const propsObj = props
          .map((p) => {
            const parts: string[] = [];
            if (p.required !== undefined) parts.push(`required: ${p.required}`);
            if (p.defaultValue !== undefined) parts.push(`default: ${p.defaultValue}`);
            return `  ${p.name}: { ${parts.join(', ')} },`;
          })
          .join('\n');
        scriptLines.push(`const props = defineProps({\n${propsObj}\n});`);
      }
    }

    if (emits.length > 0) {
      if (lang === 'ts') {
        const emitSignatures = emits
          .map((e) =>
            e.payloadType
              ? `  (e: '${e.name}', payload: ${e.payloadType}): void;`
              : `  (e: '${e.name}'): void;`
          )
          .join('\n');
        scriptLines.push(`const emit = defineEmits<{\n${emitSignatures}\n}>();`);
      } else {
        const emitNames = emits.map((e) => `'${e.name}'`).join(', ');
        scriptLines.push(`const emit = defineEmits([${emitNames}]);`);
      }
    }

    if (scriptLines.length === 0) {
      scriptLines.push(`// ${componentName} logic`);
    }
  } else {
    scriptLines.push(`import { defineComponent } from 'vue';`);
    scriptLines.push('');
    scriptLines.push(`export default defineComponent({`);
    scriptLines.push(`  name: '${componentName}',`);
    if (props.length > 0) {
      const propNames = props.map((p) => `'${p.name}'`).join(', ');
      scriptLines.push(`  props: [${propNames}],`);
    }
    if (emits.length > 0) {
      const emitNames = emits.map((e) => `'${e.name}'`).join(', ');
      scriptLines.push(`  emits: [${emitNames}],`);
    }
    scriptLines.push(`});`);
  }

  const templateLines: string[] = [`<template>`, `  <div class="${kebabName}">`];
  const firstProp = props[0];
  const firstEmit = emits[0];
  if (firstProp) {
    templateLines.push(`    <h2>{{ props.${firstProp.name} }}</h2>`);
  } else {
    templateLines.push(`    <slot>${componentName}</slot>`);
  }
  if (firstEmit) {
    templateLines.push(
      `    <button type="button" @click="emit('${firstEmit.name}')">${firstEmit.name}</button>`
    );
  }
  templateLines.push(`  </div>`, `</template>`);

  const styleAttrs: string[] = [];
  if (styleLang === 'scss') styleAttrs.push('lang="scss"');
  if (scoped) styleAttrs.push('scoped');
  const styleOpen = `<style${styleAttrs.length ? ' ' + styleAttrs.join(' ') : ''}>`;

  const styleBody =
    styleLang === 'scss'
      ? `.${kebabName} {\n  display: flex;\n  flex-direction: column;\n  gap: 0.5rem;\n}`
      : `.${kebabName} {\n  display: flex;\n  flex-direction: column;\n  gap: 0.5rem;\n}`;

  const content = [
    scriptOpen,
    ...scriptLines,
    '</script>',
    '',
    ...templateLines,
    '',
    styleOpen,
    styleBody,
    '</style>',
    '',
  ].join('\n');

  const fileName = `${componentName}.vue`;
  return {
    fileName,
    path: joinDir(directory, fileName),
    content,
  };
}

/**
 * F142: Generates a Pinia store in setup or options syntax, with an optional Vitest test file.
 */
export function generatePiniaStore(
  options: GeneratePiniaStoreOptions
): GeneratedPiniaStoreResult {
  const baseName = toCamelCase(options.name.replace(/^use/i, '').replace(/Store$/i, ''));
  const storeId = toKebabCase(baseName);
  const pascalName = toPascalCase(baseName);
  const hookName = `use${pascalName}Store`;
  const style = options.style ?? 'setup';
  const lang = options.lang ?? 'ts';
  const ext = lang === 'ts' ? 'ts' : 'js';
  const directory = options.directory ?? 'src/stores';

  const defaultField = { name: 'count', type: 'number', initialValue: '0' };
  const fields =
    options.stateFields && options.stateFields.length > 0
      ? options.stateFields
      : [defaultField];
  const firstField = fields[0] ?? defaultField;

  let content: string;
  if (style === 'setup') {
    const stateDecls = fields.map((f) =>
      lang === 'ts' && f.type
        ? `  const ${f.name} = ref<${f.type}>(${f.initialValue});`
        : `  const ${f.name} = ref(${f.initialValue});`
    );
    const getterLine = `  const summary = computed(() => String(${firstField.name}.value));`;
    const resetLines = fields.map((f) => `    ${f.name}.value = ${f.initialValue};`);
    const returnNames = [...fields.map((f) => f.name), 'summary', 'reset'];

    content = [
      `import { computed, ref } from 'vue';`,
      `import { defineStore } from 'pinia';`,
      '',
      `export const ${hookName} = defineStore('${storeId}', () => {`,
      ...stateDecls,
      '',
      getterLine,
      '',
      `  function reset() {`,
      ...resetLines,
      `  }`,
      '',
      `  return { ${returnNames.join(', ')} };`,
      `});`,
      '',
    ].join('\n');
  } else {
    const stateProps = fields.map((f) => `    ${f.name}: ${f.initialValue},`);
    const resetLines = fields.map((f) => `      this.${f.name} = ${f.initialValue};`);
    const stateTypeBlock =
      lang === 'ts'
        ? [
            `export interface ${pascalName}State {`,
            ...fields.map((f) => `  ${f.name}: ${f.type ?? 'unknown'};`),
            `}`,
            '',
          ]
        : [];
    const stateReturnType = lang === 'ts' ? `: ${pascalName}State` : '';

    content = [
      `import { defineStore } from 'pinia';`,
      '',
      ...stateTypeBlock,
      `export const ${hookName} = defineStore('${storeId}', {`,
      `  state: ()${stateReturnType} => ({`,
      ...stateProps,
      `  }),`,
      `  getters: {`,
      `    summary: (state) => String(state.${firstField.name}),`,
      `  },`,
      `  actions: {`,
      `    reset() {`,
      ...resetLines,
      `    },`,
      `  },`,
      `});`,
      '',
    ].join('\n');
  }

  const fileName = `${baseName}.${ext}`;
  const storeFile: GeneratedFileResult = {
    fileName,
    path: joinDir(directory, fileName),
    content,
  };

  let testFile: GeneratedFileResult | undefined;
  if (options.includeTest) {
    const testFileName = `${baseName}.test.${ext}`;
    const testContent = [
      `import { beforeEach, describe, expect, it } from 'vitest';`,
      `import { createPinia, setActivePinia } from 'pinia';`,
      `import { ${hookName} } from './${baseName}';`,
      '',
      `describe('${hookName}', () => {`,
      `  beforeEach(() => {`,
      `    setActivePinia(createPinia());`,
      `  });`,
      '',
      `  it('initializes and resets state', () => {`,
      `    const store = ${hookName}();`,
      `    expect(store.${firstField.name}).toBeDefined();`,
      `    store.reset();`,
      `    expect(store.summary).toBeDefined();`,
      `  });`,
      `});`,
      '',
    ].join('\n');
    testFile = {
      fileName: testFileName,
      path: joinDir(directory, testFileName),
      content: testContent,
    };
  }

  return { storeFile, testFile };
}

/**
 * F143: Generates an idiomatic Vue 3 composable (use*.ts / use*.js).
 */
export function generateVueComposable(
  options: GenerateVueComposableOptions
): GeneratedFileResult {
  const stripped = options.name.replace(/^use/i, '');
  const pascal = toPascalCase(stripped || 'State');
  const composableName = `use${pascal}`;
  const lang = options.lang ?? 'ts';
  const ext = lang === 'ts' ? 'ts' : 'js';
  const stateName = options.initialStateName ?? 'value';
  const stateType = options.initialStateType ?? 'string';
  const stateValue = options.initialStateValue ?? `''`;
  const directory = options.directory ?? 'src/composables';

  const lines: string[] = [];
  if (lang === 'ts') {
    lines.push(
      `import { computed, ref, type Ref, type ComputedRef } from 'vue';`,
      '',
      `export interface ${pascal}Return {`,
      `  ${stateName}: Ref<${stateType}>;`,
      `  isReady: ComputedRef<boolean>;`,
      `  set${toPascalCase(stateName)}: (next: ${stateType}) => void;`,
      `  reset: () => void;`,
      `}`,
      '',
      `export function ${composableName}(initial: ${stateType} = ${stateValue}): ${pascal}Return {`,
      `  const ${stateName} = ref<${stateType}>(initial) as Ref<${stateType}>;`,
      `  const isReady = computed(() => Boolean(${stateName}.value));`,
      '',
      `  function set${toPascalCase(stateName)}(next: ${stateType}): void {`,
      `    ${stateName}.value = next;`,
      `  }`,
      '',
      `  function reset(): void {`,
      `    ${stateName}.value = initial;`,
      `  }`,
      '',
      `  return {`,
      `    ${stateName},`,
      `    isReady,`,
      `    set${toPascalCase(stateName)},`,
      `    reset,`,
      `  };`,
      `}`,
      ''
    );
  } else {
    lines.push(
      `import { computed, ref } from 'vue';`,
      '',
      `export function ${composableName}(initial = ${stateValue}) {`,
      `  const ${stateName} = ref(initial);`,
      `  const isReady = computed(() => Boolean(${stateName}.value));`,
      '',
      `  function set${toPascalCase(stateName)}(next) {`,
      `    ${stateName}.value = next;`,
      `  }`,
      '',
      `  function reset() {`,
      `    ${stateName}.value = initial;`,
      `  }`,
      '',
      `  return {`,
      `    ${stateName},`,
      `    isReady,`,
      `    set${toPascalCase(stateName)},`,
      `    reset,`,
      `  };`,
      `}`,
      ''
    );
  }

  const fileName = `${composableName}.${ext}`;
  return {
    fileName,
    path: joinDir(directory, fileName),
    content: lines.join('\n'),
  };
}

/**
 * Helper to extract balanced block content starting from an opening brace/bracket.
 */
function extractBalancedBlock(
  source: string,
  openIndex: number,
  openChar = '{',
  closeChar = '}'
): { content: string; endIndex: number } | null {
  if (source[openIndex] !== openChar) return null;
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let escaped = false;

  for (let i = openIndex; i < source.length; i++) {
    const ch = source[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (!inDouble && !inTemplate && ch === "'") {
      inSingle = !inSingle;
      continue;
    }
    if (!inSingle && !inTemplate && ch === '"') {
      inDouble = !inDouble;
      continue;
    }
    if (!inSingle && !inDouble && ch === '`') {
      inTemplate = !inTemplate;
      continue;
    }
    if (inSingle || inDouble || inTemplate) continue;

    if (ch === openChar) depth++;
    else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        return {
          content: source.slice(openIndex + 1, i),
          endIndex: i,
        };
      }
    }
  }
  return null;
}

function splitTopLevelEntries(block: string): string[] {
  const entries: string[] = [];
  let depthBrace = 0;
  let depthParen = 0;
  let depthBracket = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let escaped = false;
  let start = 0;

  for (let i = 0; i < block.length; i++) {
    const ch = block[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (!inDouble && !inTemplate && ch === "'") {
      inSingle = !inSingle;
      continue;
    }
    if (!inSingle && !inTemplate && ch === '"') {
      inDouble = !inDouble;
      continue;
    }
    if (!inSingle && !inDouble && ch === '`') {
      inTemplate = !inTemplate;
      continue;
    }
    if (inSingle || inDouble || inTemplate) continue;

    if (ch === '{') depthBrace++;
    else if (ch === '}') depthBrace--;
    else if (ch === '(') depthParen++;
    else if (ch === ')') depthParen--;
    else if (ch === '[') depthBracket++;
    else if (ch === ']') depthBracket--;
    else if (ch === ',' && depthBrace === 0 && depthParen === 0 && depthBracket === 0) {
      const part = block.slice(start, i).trim();
      if (part) entries.push(part);
      start = i + 1;
    }
  }
  const tail = block.slice(start).trim();
  if (tail) entries.push(tail);
  return entries;
}

function findPropertyBlock(
  objBody: string,
  propName: string
): { content: string; openChar: string } | null {
  const regex = new RegExp(`(?:^|[,\\n\\s])${propName}\\s*:\\s*([\\{\\[])`, 'm');
  const match = regex.exec(objBody);
  if (!match || !match[1]) return null;
  const openChar = match[1];
  const closeChar = openChar === '{' ? '}' : ']';
  const openIdx = match.index + match[0].length - 1;
  const extracted = extractBalancedBlock(objBody, openIdx, openChar, closeChar);
  if (!extracted) return null;
  return { content: extracted.content, openChar };
}

function findMethodBody(objBody: string, methodName: string): { params: string; body: string } | null {
  const regex = new RegExp(`(?:^|[,\\n\\s])(?:async\\s+)?${methodName}\\s*\\(([^)]*)\\)\\s*\\{`, 'm');
  const match = regex.exec(objBody);
  if (!match) return null;
  const openIdx = match.index + match[0].length - 1;
  const extracted = extractBalancedBlock(objBody, openIdx, '{', '}');
  if (!extracted) return null;
  return { params: (match[1] ?? '').trim(), body: extracted.content.trim() };
}

/**
 * F144: Assisted migration from Vue Options API (data, computed, methods, props, emits, mounted)
 * to <script setup>.
 */
export function migrateOptionsToScriptSetup(sfcCode: string): OptionsMigrationResult {
  const warnings: string[] = [];
  const migratedSections: string[] = [];

  const scriptMatch = /<script(\b[^>]*)>([\s\S]*?)<\/script>/m.exec(sfcCode);
  if (!scriptMatch) {
    return {
      code: sfcCode,
      migratedSections: [],
      warnings: ['No <script> block found to migrate.'],
    };
  }

  const rawAttrs = scriptMatch[1] ?? '';
  if (/\bsetup\b/.test(rawAttrs)) {
    return {
      code: sfcCode,
      migratedSections: [],
      warnings: ['Component already uses <script setup>.'],
    };
  }

  const scriptBody = scriptMatch[2] ?? '';
  const exportMatch = /export\s+default\s+(?:defineComponent\s*\(\s*)?\{/m.exec(scriptBody);
  if (!exportMatch) {
    return {
      code: sfcCode,
      migratedSections: [],
      warnings: ['Could not locate `export default { ... }` Options API object.'],
    };
  }

  const openBraceIdx = exportMatch.index + exportMatch[0].length - 1;
  const optionsObj = extractBalancedBlock(scriptBody, openBraceIdx, '{', '}');
  if (!optionsObj) {
    return {
      code: sfcCode,
      migratedSections: [],
      warnings: ['Malformed Options API object literal.'],
    };
  }

  const objBody = optionsObj.content;
  const vueImports = new Set<string>();
  const dataNames = new Set<string>();
  const computedNames = new Set<string>();
  const propNames = new Set<string>();
  const methodNames = new Set<string>();

  const outputLines: string[] = [];

  // Preserve non-vue imports from original script
  const importRegex = /^import\s+[\s\S]*?from\s+['"]([^'"]+)['"];?/gm;
  const preservedImports: string[] = [];
  let impMatch: RegExpExecArray | null;
  while ((impMatch = importRegex.exec(scriptBody)) !== null) {
    if (impMatch[1] !== 'vue') {
      preservedImports.push(impMatch[0]);
    }
  }

  // 1. props
  const propsBlock = findPropertyBlock(objBody, 'props');
  if (propsBlock) {
    migratedSections.push('props');
    if (propsBlock.openChar === '[') {
      const items = splitTopLevelEntries(propsBlock.content);
      for (const item of items) {
        const clean = item.replace(/^['"`]|['"`]$/g, '');
        if (clean) propNames.add(clean);
      }
      outputLines.push(`const props = defineProps([${propsBlock.content.trim()}]);`);
    } else {
      const items = splitTopLevelEntries(propsBlock.content);
      for (const item of items) {
        const keyMatch = /^([a-zA-Z_$][\w$]*)\s*:/.exec(item);
        if (keyMatch && keyMatch[1]) propNames.add(keyMatch[1]);
      }
      outputLines.push(`const props = defineProps({${propsBlock.content}});`);
    }
  }

  // 2. emits
  const emitsBlock = findPropertyBlock(objBody, 'emits');
  if (emitsBlock) {
    migratedSections.push('emits');
    const wrapper = emitsBlock.openChar === '[' ? `[${emitsBlock.content.trim()}]` : `{${emitsBlock.content}}`;
    outputLines.push(`const emit = defineEmits(${wrapper});`);
  }

  // 3. data()
  const dataMethod = findMethodBody(objBody, 'data');
  const dataEntries: Array<{ key: string; value: string }> = [];
  if (dataMethod) {
    const returnMatch = /return\s*\{/.exec(dataMethod.body);
    if (returnMatch) {
      const retOpen = returnMatch.index + returnMatch[0].length - 1;
      const retObj = extractBalancedBlock(dataMethod.body, retOpen, '{', '}');
      if (retObj) {
        migratedSections.push('data');
        vueImports.add('ref');
        for (const entry of splitTopLevelEntries(retObj.content)) {
          const kv = /^([a-zA-Z_$][\w$]*)\s*:\s*([\s\S]+)$/.exec(entry);
          if (kv && kv[1] && kv[2] !== undefined) {
            dataNames.add(kv[1]);
            dataEntries.push({ key: kv[1], value: kv[2].trim() });
          }
        }
      }
    }
  }

  // Collect computed & method names first so `this.*` rewriting knows all identifiers
  const computedBlock = findPropertyBlock(objBody, 'computed');
  const computedEntries: Array<{ name: string; body: string }> = [];
  if (computedBlock && computedBlock.openChar === '{') {
    migratedSections.push('computed');
    vueImports.add('computed');
    for (const entry of splitTopLevelEntries(computedBlock.content)) {
      const fnMatch = /^([a-zA-Z_$][\w$]*)\s*\([^)]*\)\s*\{([\s\S]*)\}$/.exec(entry);
      if (fnMatch && fnMatch[1]) {
        computedNames.add(fnMatch[1]);
        computedEntries.push({ name: fnMatch[1], body: (fnMatch[2] ?? '').trim() });
      }
    }
  }

  const methodsBlock = findPropertyBlock(objBody, 'methods');
  const methodEntries: Array<{ name: string; asyncPrefix: string; params: string; body: string }> = [];
  if (methodsBlock && methodsBlock.openChar === '{') {
    migratedSections.push('methods');
    for (const entry of splitTopLevelEntries(methodsBlock.content)) {
      const fnMatch = /^(async\s+)?([a-zA-Z_$][\w$]*)\s*\(([^)]*)\)\s*\{([\s\S]*)\}$/.exec(entry);
      if (fnMatch && fnMatch[2]) {
        methodNames.add(fnMatch[2]);
        methodEntries.push({
          asyncPrefix: fnMatch[1] ? 'async ' : '',
          name: fnMatch[2],
          params: (fnMatch[3] ?? '').trim(),
          body: (fnMatch[4] ?? '').trim(),
        });
      }
    }
  }

  const rewriteThisRefs = (code: string): string => {
    let result = code.replace(/this\.\$emit\s*\(/g, 'emit(');
    result = result.replace(/this\.([a-zA-Z_$][\w$]*)/g, (_full, id: string) => {
      if (dataNames.has(id) || computedNames.has(id)) return `${id}.value`;
      if (propNames.has(id)) return `props.${id}`;
      if (methodNames.has(id)) return id;
      warnings.push(`Unresolved 'this.${id}' reference left as '${id}'.`);
      return id;
    });
    return result;
  };

  for (const d of dataEntries) {
    outputLines.push(`const ${d.key} = ref(${d.value});`);
  }

  for (const c of computedEntries) {
    const rewritten = rewriteThisRefs(c.body);
    outputLines.push(`const ${c.name} = computed(() => {\n  ${rewritten}\n});`);
  }

  for (const m of methodEntries) {
    const rewritten = rewriteThisRefs(m.body);
    outputLines.push(`${m.asyncPrefix}function ${m.name}(${m.params}) {\n  ${rewritten}\n}`);
  }

  // 4. Lifecycle hooks (mounted, unmounted, beforeUnmount)
  const lifecycleMap: Array<[string, string]> = [
    ['mounted', 'onMounted'],
    ['unmounted', 'onUnmounted'],
    ['beforeUnmount', 'onBeforeUnmount'],
  ];
  for (const [optHook, compHook] of lifecycleMap) {
    const found = findMethodBody(objBody, optHook);
    if (found) {
      migratedSections.push(optHook);
      vueImports.add(compHook);
      const rewritten = rewriteThisRefs(found.body);
      outputLines.push(`${compHook}(() => {\n  ${rewritten}\n});`);
    }
  }

  const finalImports: string[] = [];
  if (vueImports.size > 0) {
    finalImports.push(`import { ${Array.from(vueImports).sort().join(', ')} } from 'vue';`);
  }
  finalImports.push(...preservedImports);

  const newAttrs = ` setup${rawAttrs}`;
  const newScriptBlock = [
    `<script${newAttrs}>`,
    ...finalImports,
    ...(finalImports.length > 0 && outputLines.length > 0 ? [''] : []),
    ...outputLines,
    '</script>',
  ].join('\n');

  const updatedCode =
    sfcCode.slice(0, scriptMatch.index) +
    newScriptBlock +
    sfcCode.slice(scriptMatch.index + scriptMatch[0].length);

  return {
    code: updatedCode,
    migratedSections,
    warnings,
  };
}

/**
 * F145: Extracts a selected snippet from <template> into a new child .vue component
 * and replaces the selection in the parent with the component usage + import.
 */
export function extractTemplateToComponent(
  sfcCode: string,
  selectionStart: number,
  selectionEnd: number,
  newComponentName: string
): ExtractComponentResult {
  const componentName = toPascalCase(newComponentName);

  const templateOpen = /<template[^>]*>/m.exec(sfcCode);
  const templateCloseIdx = sfcCode.lastIndexOf('</template>');
  if (!templateOpen || templateCloseIdx === -1) {
    throw new Error('Parent SFC must contain a <template> block.');
  }

  const templateInnerStart = templateOpen.index + templateOpen[0].length;
  if (
    selectionStart < templateInnerStart ||
    selectionEnd > templateCloseIdx ||
    selectionStart >= selectionEnd
  ) {
    throw new Error('Selection range must be a non-empty span inside <template>.');
  }

  const selectedTemplate = sfcCode.slice(selectionStart, selectionEnd).trim();
  if (!selectedTemplate) {
    throw new Error('Selected template fragment is empty.');
  }

  // Infer simple identifiers referenced via {{ expr }} or :attr="expr"
  const inferredSet = new Set<string>();
  const reserved = new Set(['true', 'false', 'null', 'undefined', 'Math', 'Date', 'Number', 'String']);

  const mustacheRegex = /\{\{\s*([a-zA-Z_$][\w$]*)/g;
  let m: RegExpExecArray | null;
  while ((m = mustacheRegex.exec(selectedTemplate)) !== null) {
    if (m[1] && !reserved.has(m[1])) inferredSet.add(m[1]);
  }

  const bindRegex = /:[a-zA-Z0-9_-]+="([a-zA-Z_$][\w$]*)"/g;
  while ((m = bindRegex.exec(selectedTemplate)) !== null) {
    if (m[1] && !reserved.has(m[1])) inferredSet.add(m[1]);
  }

  const inferredProps = Array.from(inferredSet);
  const isTs = /<script[^>]*lang=["']ts["']/.test(sfcCode);

  const childLines: string[] = [];
  if (inferredProps.length > 0) {
    childLines.push(isTs ? '<script setup lang="ts">' : '<script setup>');
    if (isTs) {
      const propDecls = inferredProps.map((p) => `  ${p}?: unknown;`).join('\n');
      childLines.push(`defineProps<{\n${propDecls}\n}>();`);
    } else {
      childLines.push(`defineProps([${inferredProps.map((p) => `'${p}'`).join(', ')}]);`);
    }
    childLines.push('</script>', '');
  }
  childLines.push('<template>', `  ${selectedTemplate}`, '</template>', '');

  const propBindings = inferredProps.map((p) => `:${p}="${p}"`).join(' ');
  const replacementTag = propBindings
    ? `<${componentName} ${propBindings} />`
    : `<${componentName} />`;

  let updatedParent =
    sfcCode.slice(0, selectionStart) + replacementTag + sfcCode.slice(selectionEnd);

  const importStatement = `import ${componentName} from './${componentName}.vue';`;
  const scriptSetupMatch = /<script\b[^>]*setup[^>]*>/m.exec(updatedParent);
  if (scriptSetupMatch) {
    const insertPos = scriptSetupMatch.index + scriptSetupMatch[0].length;
    updatedParent =
      updatedParent.slice(0, insertPos) +
      `\n${importStatement}` +
      updatedParent.slice(insertPos);
  } else {
    updatedParent = `<script setup${isTs ? ' lang="ts"' : ''}>\n${importStatement}\n</script>\n\n${updatedParent}`;
  }

  return {
    updatedParentCode: updatedParent,
    extractedComponent: {
      fileName: `${componentName}.vue`,
      path: `src/components/${componentName}.vue`,
      content: childLines.join('\n'),
    },
    inferredProps,
  };
}

/**
 * F146: Curated Lucide + Heroicons catalog, search helper, and template usage formatter.
 */
export const ICON_CATALOG: readonly IconCatalogEntry[] = [
  { name: 'search', componentName: 'Search', library: 'lucide', category: 'action', tags: ['find', 'magnifier', 'lookup'], importPackage: 'lucide-vue-next' },
  { name: 'terminal', componentName: 'Terminal', library: 'lucide', category: 'dev', tags: ['cli', 'shell', 'console'], importPackage: 'lucide-vue-next' },
  { name: 'play', componentName: 'Play', library: 'lucide', category: 'media', tags: ['run', 'start', 'execute'], importPackage: 'lucide-vue-next' },
  { name: 'folder', componentName: 'Folder', library: 'lucide', category: 'files', tags: ['directory', 'vfs'], importPackage: 'lucide-vue-next' },
  { name: 'file-code', componentName: 'FileCode', library: 'lucide', category: 'files', tags: ['source', 'script', 'vue'], importPackage: 'lucide-vue-next' },
  { name: 'settings', componentName: 'Settings', library: 'lucide', category: 'ui', tags: ['gear', 'config', 'preferences'], importPackage: 'lucide-vue-next' },
  { name: 'sparkles', componentName: 'Sparkles', library: 'lucide', category: 'ai', tags: ['magic', 'generate', 'assistant'], importPackage: 'lucide-vue-next' },
  { name: 'check', componentName: 'Check', library: 'lucide', category: 'status', tags: ['success', 'done', 'ok'], importPackage: 'lucide-vue-next' },
  { name: 'alert-triangle', componentName: 'AlertTriangle', library: 'lucide', category: 'status', tags: ['warning', 'error', 'caution'], importPackage: 'lucide-vue-next' },
  { name: 'download', componentName: 'Download', library: 'lucide', category: 'action', tags: ['export', 'save'], importPackage: 'lucide-vue-next' },
  { name: 'magnifying-glass', componentName: 'MagnifyingGlassIcon', library: 'heroicons', category: 'action', tags: ['search', 'find'], importPackage: '@heroicons/vue/24/outline' },
  { name: 'command-line', componentName: 'CommandLineIcon', library: 'heroicons', category: 'dev', tags: ['terminal', 'shell', 'cli'], importPackage: '@heroicons/vue/24/outline' },
  { name: 'cog-6-tooth', componentName: 'Cog6ToothIcon', library: 'heroicons', category: 'ui', tags: ['settings', 'gear', 'config'], importPackage: '@heroicons/vue/24/outline' },
  { name: 'folder-open', componentName: 'FolderOpenIcon', library: 'heroicons', category: 'files', tags: ['directory', 'open'], importPackage: '@heroicons/vue/24/outline' },
  { name: 'check-circle', componentName: 'CheckCircleIcon', library: 'heroicons', category: 'status', tags: ['success', 'pass', 'valid'], importPackage: '@heroicons/vue/24/outline' },
  { name: 'bolt', componentName: 'BoltIcon', library: 'heroicons', category: 'action', tags: ['fast', 'vite', 'lightning'], importPackage: '@heroicons/vue/24/outline' },
];

export function searchIcons(
  query: string,
  options?: { library?: IconLibrary; category?: string; limit?: number }
): IconCatalogEntry[] {
  const q = query.trim().toLowerCase();
  const limit = options?.limit ?? 20;

  const filtered = ICON_CATALOG.filter((icon) => {
    if (options?.library && icon.library !== options.library) return false;
    if (options?.category && icon.category !== options.category) return false;
    if (!q) return true;
    return (
      icon.name.toLowerCase().includes(q) ||
      icon.componentName.toLowerCase().includes(q) ||
      icon.category.toLowerCase().includes(q) ||
      icon.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  return filtered.slice(0, limit);
}

export function formatIconTemplateUsage(
  icon: IconCatalogEntry,
  options?: { size?: number; className?: string }
): { importLine: string; templateTag: string } {
  const importLine = `import { ${icon.componentName} } from '${icon.importPackage}';`;
  const attrs: string[] = [];
  if (icon.library === 'lucide' && options?.size) {
    attrs.push(`:size="${options.size}"`);
  }
  if (options?.className) {
    attrs.push(`class="${options.className}"`);
  } else if (icon.library === 'heroicons') {
    attrs.push(`class="w-5 h-5"`);
  }
  const templateTag = attrs.length
    ? `<${icon.componentName} ${attrs.join(' ')} />`
    : `<${icon.componentName} />`;
  return { importLine, templateTag };
}

/**
 * F147: Regex tester utility with safe handling of global & zero-length matches.
 */
export function testRegexUtility(
  pattern: string,
  flags: string,
  input: string
): RegexTestResult {
  try {
    const regex = new RegExp(pattern, flags);
    const matches: RegexMatchDetail[] = [];

    if (regex.global) {
      let match: RegExpExecArray | null;
      let guard = 0;
      while ((match = regex.exec(input)) !== null && guard < 10_000) {
        guard++;
        matches.push({
          match: match[0],
          index: match.index,
          groups: match.slice(1),
          namedGroups: match.groups ? { ...match.groups } : undefined,
        });
        if (match[0].length === 0) {
          regex.lastIndex++;
        }
      }
    } else {
      const match = regex.exec(input);
      if (match) {
        matches.push({
          match: match[0],
          index: match.index,
          groups: match.slice(1),
          namedGroups: match.groups ? { ...match.groups } : undefined,
        });
      }
    }

    return {
      valid: true,
      pattern,
      flags,
      matches,
    };
  } catch (err) {
    return {
      valid: false,
      pattern,
      flags,
      matches: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function measureJsonStats(value: unknown, depth = 1): { keys: number; maxDepth: number } {
  if (value === null || typeof value !== 'object') {
    return { keys: 0, maxDepth: depth };
  }
  if (Array.isArray(value)) {
    let keys = 0;
    let maxDepth = depth;
    for (const item of value) {
      const sub = measureJsonStats(item, depth + 1);
      keys += sub.keys;
      if (sub.maxDepth > maxDepth) maxDepth = sub.maxDepth;
    }
    return { keys, maxDepth };
  }
  const entries = Object.entries(value as Record<string, unknown>);
  let keys = entries.length;
  let maxDepth = depth;
  for (const [, v] of entries) {
    const sub = measureJsonStats(v, depth + 1);
    keys += sub.keys;
    if (sub.maxDepth > maxDepth) maxDepth = sub.maxDepth;
  }
  return { keys, maxDepth };
}

/**
 * F147: JSON formatter and validator utility.
 */
export function formatJsonUtility(rawJson: string, indent = 2): JsonFormatResult {
  try {
    const parsed = JSON.parse(rawJson);
    const formatted = JSON.stringify(parsed, null, indent);
    const minified = JSON.stringify(parsed);
    const { keys, maxDepth } = measureJsonStats(parsed);
    return {
      valid: true,
      formatted,
      minified,
      stats: {
        keys,
        maxDepth,
        sizeBytes: Buffer.byteLength ? Buffer.byteLength(rawJson, 'utf8') : rawJson.length,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    let errorLine: number | undefined;
    let errorColumn: number | undefined;

    const lineColMatch = /line\s+(\d+)\s+column\s+(\d+)/i.exec(message);
    if (lineColMatch) {
      errorLine = Number(lineColMatch[1]);
      errorColumn = Number(lineColMatch[2]);
    } else {
      const posMatch = /position\s+(\d+)/i.exec(message);
      if (posMatch) {
        const pos = Number(posMatch[1]);
        const before = rawJson.slice(0, pos);
        const lines = before.split('\n');
        errorLine = lines.length;
        errorColumn = (lines[lines.length - 1]?.length ?? 0) + 1;
      }
    }

    return {
      valid: false,
      error: message,
      errorLine,
      errorColumn,
    };
  }
}

/**
 * F148: Imports code snippets from a VS Code snippet JSON object or an array of CodeSnippet.
 */
export function importSnippetsFromJson(jsonInput: string | unknown): SnippetImportResult {
  const errors: string[] = [];
  let parsed: unknown = jsonInput;

  if (typeof jsonInput === 'string') {
    try {
      parsed = JSON.parse(jsonInput);
    } catch (err) {
      return {
        snippets: [],
        errors: [`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`],
      };
    }
  }

  const snippets: CodeSnippet[] = [];

  if (Array.isArray(parsed)) {
    parsed.forEach((item, idx) => {
      if (!item || typeof item !== 'object') {
        errors.push(`Snippet at index ${idx} must be an object.`);
        return;
      }
      const rec = item as Record<string, unknown>;
      const prefix = typeof rec.prefix === 'string' ? rec.prefix.trim() : '';
      const rawBody = rec.body;
      const body =
        typeof rawBody === 'string'
          ? rawBody.split('\n')
          : Array.isArray(rawBody) && rawBody.every((l) => typeof l === 'string')
            ? (rawBody as string[])
            : null;
      if (!prefix || !body) {
        errors.push(`Snippet at index ${idx} is missing valid 'prefix' or 'body'.`);
        return;
      }
      const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : prefix;
      snippets.push({
        id: typeof rec.id === 'string' ? rec.id : toKebabCase(name),
        name,
        prefix,
        body,
        description: typeof rec.description === 'string' ? rec.description : undefined,
        scope: typeof rec.scope === 'string' ? rec.scope : undefined,
      });
    });
    return { snippets, errors };
  }

  if (parsed && typeof parsed === 'object') {
    for (const [name, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') {
        errors.push(`Snippet '${name}' must be an object.`);
        continue;
      }
      const rec = value as Record<string, unknown>;
      const rawPrefix = rec.prefix;
      const prefix =
        typeof rawPrefix === 'string'
          ? rawPrefix.trim()
          : Array.isArray(rawPrefix) && typeof rawPrefix[0] === 'string'
            ? rawPrefix[0].trim()
            : '';
      const rawBody = rec.body;
      const body =
        typeof rawBody === 'string'
          ? rawBody.split('\n')
          : Array.isArray(rawBody) && rawBody.every((l) => typeof l === 'string')
            ? (rawBody as string[])
            : null;

      if (!prefix || !body) {
        errors.push(`Snippet '${name}' is missing valid 'prefix' or 'body'.`);
        continue;
      }
      snippets.push({
        id: toKebabCase(name),
        name,
        prefix,
        body,
        description: typeof rec.description === 'string' ? rec.description : undefined,
        scope: typeof rec.scope === 'string' ? rec.scope : undefined,
      });
    }
    return { snippets, errors };
  }

  return {
    snippets: [],
    errors: ['Snippets payload must be a JSON object or array.'],
  };
}

export type SnippetUrlFetcher = (url: string) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

/**
 * F148: Parses and imports snippets from an HTTP(S) or data: URL.
 */
export async function parseSnippetsUrl(
  url: string,
  fetcher?: SnippetUrlFetcher
): Promise<SnippetImportResult> {
  const trimmed = url.trim();
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    return { snippets: [], errors: [`Invalid URL: ${url}`] };
  }

  if (parsedUrl.protocol === 'data:') {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx === -1) {
      return { snippets: [], errors: ['Malformed data URL.'] };
    }
    const meta = trimmed.slice(5, commaIdx);
    const payload = trimmed.slice(commaIdx + 1);
    try {
      const decoded = /;base64/i.test(meta)
        ? Buffer.from(payload, 'base64').toString('utf8')
        : decodeURIComponent(payload);
      return importSnippetsFromJson(decoded);
    } catch (err) {
      return {
        snippets: [],
        errors: [`Failed to decode data URL: ${err instanceof Error ? err.message : String(err)}`],
      };
    }
  }

  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    return {
      snippets: [],
      errors: [`Unsupported URL protocol '${parsedUrl.protocol}'. Use http(s): or data:.`],
    };
  }

  const resolvedFetcher: SnippetUrlFetcher | undefined =
    fetcher ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : undefined);

  if (!resolvedFetcher) {
    return { snippets: [], errors: ['No fetch implementation available in this environment.'] };
  }

  try {
    const response = await resolvedFetcher(parsedUrl.toString());
    if (!response.ok) {
      return {
        snippets: [],
        errors: [`HTTP ${response.status} while fetching snippets from ${parsedUrl.toString()}`],
      };
    }
    const text = await response.text();
    return importSnippetsFromJson(text);
  } catch (err) {
    return {
      snippets: [],
      errors: [`Network error fetching snippets: ${err instanceof Error ? err.message : String(err)}`],
    };
  }
}
