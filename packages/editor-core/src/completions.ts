import {
  type Completion,
  type CompletionContext,
  type CompletionResult,
  type CompletionSource,
  snippetCompletion,
} from '@codemirror/autocomplete';
import { keymap, type EditorView } from '@codemirror/view';
import type { Extension } from '@codemirror/state';
import { analyzeFile, parseSfcBlocks, resolveImportPath } from './languageService';

// ---------------------------------------------------------------------------
// F002: Contextual Vue Directives Autocomplete
// ---------------------------------------------------------------------------

export interface VueDirectiveSpec {
  name: string;
  detail: string;
  info: string;
  apply: string;
  modifiers?: string[];
}

export const VUE_DIRECTIVES: VueDirectiveSpec[] = [
  {
    name: 'v-if',
    detail: 'Conditional rendering',
    info: 'Conditionally renders an element based on the truthiness of the expression.',
    apply: 'v-if=""',
  },
  {
    name: 'v-else-if',
    detail: 'Chained conditional rendering',
    info: 'Denotes the "else if block" for `v-if`. Must follow a `v-if` or `v-else-if` element.',
    apply: 'v-else-if=""',
  },
  {
    name: 'v-else',
    detail: 'Fallback conditional rendering',
    info: 'Denotes the "else block" for `v-if` or `v-else-if`. Does not expect an expression.',
    apply: 'v-else',
  },
  {
    name: 'v-for',
    detail: 'List rendering',
    info: 'Renders the element or template block multiple times based on the source data.',
    apply: 'v-for="item in items" :key="item.id"',
  },
  {
    name: 'v-model',
    detail: 'Two-way data binding',
    info: 'Creates a two-way binding on a form input element or a component.',
    apply: 'v-model=""',
    modifiers: ['lazy', 'number', 'trim'],
  },
  {
    name: 'v-bind',
    detail: 'Dynamic attribute binding',
    info: 'Dynamically binds one or more attributes, or a component prop to an expression (shorthand `:`).',
    apply: 'v-bind:=""',
    modifiers: ['camel', 'prop', 'attr'],
  },
  {
    name: 'v-on',
    detail: 'Event listener',
    info: 'Attaches an event listener to the element (shorthand `@`).',
    apply: 'v-on:=""',
    modifiers: ['stop', 'prevent', 'capture', 'self', 'once', 'passive', 'enter', 'esc'],
  },
  {
    name: 'v-slot',
    detail: 'Named / scoped slot',
    info: 'Denotes named slots or slots that expect to receive props (shorthand `#`).',
    apply: 'v-slot:default=""',
  },
  {
    name: 'v-show',
    detail: 'Toggle CSS display visibility',
    info: 'Toggles the element display CSS property based on the truthiness of the expression.',
    apply: 'v-show=""',
  },
  {
    name: 'v-html',
    detail: 'Render raw HTML',
    info: 'Updates the element `innerHTML`. Note: contents are inserted as plain HTML.',
    apply: 'v-html=""',
  },
  {
    name: 'v-text',
    detail: 'Set textContent',
    info: 'Updates the element `textContent`.',
    apply: 'v-text=""',
  },
  {
    name: 'v-once',
    detail: 'Render element once',
    info: 'Renders the element and component once only, skipping future updates.',
    apply: 'v-once',
  },
  {
    name: 'v-memo',
    detail: 'Memoize template sub-tree',
    info: 'Memoizes a sub-tree of the template based on a dependency array.',
    apply: 'v-memo="[]"',
  },
  {
    name: 'v-cloak',
    detail: 'Hide uncompiled template',
    info: 'Used to hide un-compiled template until the component instance is ready.',
    apply: 'v-cloak',
  },
];

export function isInsideTemplateBlock(doc: string, offset: number): boolean {
  const blocks = parseSfcBlocks(doc);
  if (blocks.length === 0) return true; // Plain HTML or snippet without SFC wrapper
  return blocks.some(
    (b) => b.type === 'template' && offset >= b.contentStartOffset && offset <= b.contentEndOffset
  );
}

export function isInsideStyleBlock(doc: string, offset: number): boolean {
  const blocks = parseSfcBlocks(doc);
  return blocks.some(
    (b) => b.type === 'style' && offset >= b.contentStartOffset && offset <= b.contentEndOffset
  );
}

export function getDirectiveCompletions(prefix: string): Completion[] {
  const lower = prefix.toLowerCase();
  return VUE_DIRECTIVES.filter((d) => d.name.startsWith(lower) || lower === '').map((d) => ({
    label: d.name,
    type: 'keyword',
    detail: d.detail,
    info: d.info,
    apply: d.apply,
    boost: d.name.startsWith(lower) ? 10 : 0,
  }));
}

export const vueDirectiveCompletionSource: CompletionSource = (
  context: CompletionContext
): CompletionResult | null => {
  const doc = context.state.doc.toString();
  if (!isInsideTemplateBlock(doc, context.pos)) return null;

  // Check if we're typing a directive modifier (e.g., v-on:click.prev or @click. or v-model.)
  const modMatch = context.matchBefore(/(?:v-(?:on|model|bind)(?::[\w-]+)?|@[\w-]+)\.[\w-]*/);
  if (modMatch) {
    const dotIdx = modMatch.text.lastIndexOf('.');
    const base = modMatch.text.slice(0, dotIdx);
    const modPrefix = modMatch.text.slice(dotIdx + 1).toLowerCase();
    const directiveName = base.startsWith('@')
      ? 'v-on'
      : base.startsWith('v-model')
        ? 'v-model'
        : base.startsWith('v-bind')
          ? 'v-bind'
          : 'v-on';
    const spec = VUE_DIRECTIVES.find((d) => d.name === directiveName);
    if (spec?.modifiers) {
      const options: Completion[] = spec.modifiers
        .filter((m) => m.startsWith(modPrefix))
        .map((m) => ({
          label: m,
          type: 'property',
          detail: `${directiveName} modifier`,
        }));
      if (options.length > 0) {
        return {
          from: modMatch.from + dotIdx + 1,
          options,
        };
      }
    }
  }

  // Match v-... inside an open HTML/Vue tag
  const word = context.matchBefore(/v-[a-z-]*/i);
  if (!word && !context.explicit) return null;

  // Ensure cursor is inside an opening tag (<tag ... | >)
  const before = doc.slice(Math.max(0, context.pos - 300), context.pos);
  const lastOpen = before.lastIndexOf('<');
  const lastClose = before.lastIndexOf('>');
  if (lastOpen === -1 || lastClose > lastOpen) return null;

  const prefix = word ? word.text : '';
  const options = getDirectiveCompletions(prefix);
  if (options.length === 0) return null;

  return {
    from: word ? word.from : context.pos,
    options,
  };
};

// ---------------------------------------------------------------------------
// F003: Imported Component Props, Emits & Slots Autocomplete
// ---------------------------------------------------------------------------

export interface ComponentCompletionItem {
  label: string;
  kind: 'prop' | 'emit' | 'slot' | 'component';
  detail: string;
  info?: string;
  apply: string;
}

function toKebabCase(str: string): string {
  return str.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

export function getComponentCompletions(
  files: Record<string, string>,
  filePath: string,
  componentName: string,
  kind: 'prop' | 'emit' | 'slot' | 'all' = 'all'
): ComponentCompletionItem[] {
  const content = files[filePath];
  if (content === undefined) return [];

  const analysis = analyzeFile(filePath, content);
  const targetImport = analysis.imports.find((imp) => {
    if (!imp.defaultImport) return false;
    return (
      imp.defaultImport === componentName ||
      toKebabCase(imp.defaultImport) === componentName.toLowerCase()
    );
  });

  if (!targetImport) return [];

  const targetPath = resolveImportPath(files, filePath, targetImport.source);
  if (!targetPath || files[targetPath] === undefined) return [];

  const compAnalysis = analyzeFile(targetPath, files[targetPath]);
  const items: ComponentCompletionItem[] = [];

  if (kind === 'prop' || kind === 'all') {
    for (const prop of compAnalysis.props) {
      items.push({
        label: `:${prop.name}`,
        kind: 'prop',
        detail: `prop${prop.required ? ' (required)' : ''}: ${prop.type}`,
        info: prop.jsdoc ?? `Prop \`${prop.name}\` of \`${componentName}\``,
        apply: `:${prop.name}=""`,
      });
    }
  }

  if (kind === 'emit' || kind === 'all') {
    for (const emit of compAnalysis.emits) {
      items.push({
        label: `@${emit.name}`,
        kind: 'emit',
        detail: emit.payloadType ? `emit(${emit.payloadType})` : 'emit',
        info: `Event \`${emit.name}\` emitted by \`${componentName}\``,
        apply: `@${emit.name}=""`,
      });
    }
  }

  if (kind === 'slot' || kind === 'all') {
    for (const slot of compAnalysis.slots) {
      items.push({
        label: `#${slot.name}`,
        kind: 'slot',
        detail: slot.propsType ? `slot(${slot.propsType})` : 'slot',
        info: `Slot \`${slot.name}\` of \`${componentName}\``,
        apply: `#${slot.name}`,
      });
    }
  }

  return items;
}

export function createProjectCompletionSource(
  getFiles: () => Record<string, string>,
  getFilePath: () => string
): CompletionSource {
  return (context: CompletionContext): CompletionResult | null => {
    const doc = context.state.doc.toString();
    if (!isInsideTemplateBlock(doc, context.pos)) return null;

    const files = { ...getFiles(), [getFilePath()]: doc };
    const filePath = getFilePath();

    // Check if cursor is inside an opening tag of an imported component: <MyButton ... |
    const before = doc.slice(Math.max(0, context.pos - 500), context.pos);
    const openTagMatch = /<([A-Za-z][\w-]*)\s+[^>]*$/.exec(before);
    if (openTagMatch?.[1]) {
      const tagName = openTagMatch[1];
      const token = context.matchBefore(/[:@#]?[\w-]*/);
      const prefix = token?.text ?? '';
      let kind: 'prop' | 'emit' | 'slot' | 'all' = 'all';
      if (prefix.startsWith(':')) kind = 'prop';
      else if (prefix.startsWith('@')) kind = 'emit';
      else if (prefix.startsWith('#')) kind = 'slot';

      const items = getComponentCompletions(files, filePath, tagName, kind);
      if (items.length > 0) {
        return {
          from: token ? token.from : context.pos,
          options: items.map((item) => ({
            label: item.label,
            type: item.kind === 'emit' ? 'function' : 'property',
            detail: item.detail,
            info: item.info,
            apply: item.apply,
          })),
        };
      }
    }

    // Also suggest imported component names right after '<'
    const tagStart = context.matchBefore(/<[A-Za-z][\w-]*/);
    if (tagStart) {
      const analysis = analyzeFile(filePath, doc);
      const comps = analysis.imports
        .filter((imp) => imp.defaultImport && imp.source.endsWith('.vue'))
        .map((imp) => ({
          label: `<${imp.defaultImport!}`,
          type: 'class' as const,
          detail: `Component (${imp.source})`,
          apply: `<${imp.defaultImport!} />`,
        }));
      if (comps.length > 0) {
        return {
          from: tagStart.from,
          options: comps,
        };
      }
    }

    return null;
  };
}

// ---------------------------------------------------------------------------
// F017: Built-in Vue 3 Snippets
// ---------------------------------------------------------------------------

export interface VueSnippetSpec {
  prefix: string;
  detail: string;
  info: string;
  template: string;
}

export const VUE_SNIPPETS: VueSnippetSpec[] = [
  {
    prefix: 'vbase',
    detail: 'Vue 3 SFC (<script setup lang="ts">)',
    info: 'Scaffolds a complete Vue 3 Single File Component with TypeScript script setup, template, and scoped style.',
    template: `<script setup lang="ts">\n\${1}\n</script>\n\n<template>\n  <div>\n    \${2}\n  </div>\n</template>\n\n<style scoped>\n\${3}\n</style>`,
  },
  {
    prefix: 'vref',
    detail: 'Vue 3 ref<T>()',
    info: 'Creates a typed reactive ref declaration.',
    template: `const \${1:value} = ref<\${2:string}>(\${3:''});`,
  },
  {
    prefix: 'vcomputed',
    detail: 'Vue 3 computed()',
    info: 'Creates a computed property.',
    template: `const \${1:derived} = computed(() => {\n  return \${2};\n});`,
  },
  {
    prefix: 'vwatch',
    detail: 'Vue 3 watch()',
    info: 'Creates a watcher on a reactive source.',
    template: `watch(\${1:source}, (newVal, oldVal) => {\n  \${2}\n});`,
  },
  {
    prefix: 'vprops',
    detail: 'Vue 3 defineProps<T>()',
    info: 'Declares typed component props using defineProps.',
    template: `const props = defineProps<{\n  \${1:title}: \${2:string};\n}>();`,
  },
  {
    prefix: 'vemits',
    detail: 'Vue 3 defineEmits<T>()',
    info: 'Declares typed component emits using defineEmits.',
    template: `const emit = defineEmits<{\n  (e: '\${1:update}', value: \${2:string}): void;\n}>();`,
  },
  {
    prefix: 'vstore',
    detail: 'Pinia setup store',
    info: 'Creates a Pinia composition API store.',
    template: `import { defineStore } from 'pinia';\nimport { ref, computed } from 'vue';\n\nexport const use\${1:Main}Store = defineStore('\${2:main}', () => {\n  const count = ref(0);\n  const doubled = computed(() => count.value * 2);\n  function increment() {\n    count.value++;\n  }\n  return { count, doubled, increment };\n});`,
  },
  {
    prefix: 'vcomposable',
    detail: 'Vue 3 composable function',
    info: 'Creates a reusable Vue 3 composable function.',
    template: `import { ref, onMounted, onUnmounted } from 'vue';\n\nexport function use\${1:Feature}() {\n  const state = ref(\${2:null});\n\n  onMounted(() => {\n    \${3}\n  });\n\n  onUnmounted(() => {\n    \${4}\n  });\n\n  return { state };\n}`,
  },
];

export const vueSnippetCompletionSource: CompletionSource = (
  context: CompletionContext
): CompletionResult | null => {
  const word = context.matchBefore(/v[a-z]*/i);
  if (!word && !context.explicit) return null;

  const prefix = (word?.text ?? '').toLowerCase();
  const matched = VUE_SNIPPETS.filter((s) => s.prefix.startsWith(prefix));
  if (matched.length === 0) return null;

  return {
    from: word ? word.from : context.pos,
    options: matched.map((s) =>
      snippetCompletion(s.template, {
        label: s.prefix,
        type: 'snippet',
        detail: s.detail,
        info: s.info,
      })
    ),
  };
};

// ---------------------------------------------------------------------------
// F018: Emmet Expander (<template> & <style>) + CodeMirror Extension
// ---------------------------------------------------------------------------

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const CSS_EMMET_MAP: Record<string, string> = {
  df: 'display: flex;',
  dg: 'display: grid;',
  db: 'display: block;',
  dib: 'display: inline-block;',
  di: 'display: inline;',
  dn: 'display: none;',
  fdc: 'flex-direction: column;',
  fdr: 'flex-direction: row;',
  fww: 'flex-wrap: wrap;',
  aic: 'align-items: center;',
  aifs: 'align-items: flex-start;',
  aife: 'align-items: flex-end;',
  jcc: 'justify-content: center;',
  jcsb: 'justify-content: space-between;',
  jcsa: 'justify-content: space-around;',
  jcfs: 'justify-content: flex-start;',
  jcfe: 'justify-content: flex-end;',
  posr: 'position: relative;',
  posa: 'position: absolute;',
  posf: 'position: fixed;',
  poss: 'position: sticky;',
  tac: 'text-align: center;',
  tal: 'text-align: left;',
  tar: 'text-align: right;',
  cp: 'cursor: pointer;',
  oh: 'overflow: hidden;',
  oa: 'overflow: auto;',
  w100p: 'width: 100%;',
  h100p: 'height: 100%;',
  m0a: 'margin: 0 auto;',
};

const CSS_NUMERIC_PREFIXES: Record<string, string> = {
  w: 'width',
  h: 'height',
  mw: 'min-width',
  mh: 'min-height',
  maw: 'max-width',
  mah: 'max-height',
  m: 'margin',
  mt: 'margin-top',
  mr: 'margin-right',
  mb: 'margin-bottom',
  ml: 'margin-left',
  p: 'padding',
  pt: 'padding-top',
  pr: 'padding-right',
  pb: 'padding-bottom',
  pl: 'padding-left',
  g: 'gap',
  fz: 'font-size',
  fw: 'font-weight',
  lh: 'line-height',
  br: 'border-radius',
  z: 'z-index',
  op: 'opacity',
  t: 'top',
  r: 'right',
  b: 'bottom',
  l: 'left',
};

const UNITLESS_CSS_PROPS = new Set(['font-weight', 'line-height', 'z-index', 'opacity']);

function expandCssEmmet(abbr: string): string | null {
  const trimmed = abbr.trim();
  if (!trimmed) return null;

  if (CSS_EMMET_MAP[trimmed]) {
    return CSS_EMMET_MAP[trimmed]!;
  }

  // Color shortcuts: bg#fff, c#333
  const colorMatch = /^(bg|c)(#[0-9a-fA-F]{3,8})$/.exec(trimmed);
  if (colorMatch) {
    const prop = colorMatch[1] === 'bg' ? 'background-color' : 'color';
    return `${prop}: ${colorMatch[2]};`;
  }

  // Numeric shortcuts: w100, p16, m10p, fz14, br8, fw700, w50rem
  const numMatch = /^([a-z]+)(-?\d+(?:\.\d+)?)(p|rem|em|vh|vw|%)?$/.exec(trimmed);
  if (numMatch && numMatch[1] && numMatch[2]) {
    const prop = CSS_NUMERIC_PREFIXES[numMatch[1]];
    if (prop) {
      const value = numMatch[2];
      const unitToken = numMatch[3];
      let unit = '';
      if (unitToken === 'p') unit = '%';
      else if (unitToken) unit = unitToken;
      else if (value !== '0' && !UNITLESS_CSS_PROPS.has(prop)) unit = 'px';
      return `${prop}: ${value}${unit};`;
    }
  }

  return null;
}

interface EmmetNode {
  tag: string;
  id?: string;
  classes: string[];
  attrs: Array<{ name: string; value?: string }>;
  text?: string;
  count: number;
  children: EmmetNode[];
}

function parseSingleElement(token: string): EmmetNode | null {
  let rest = token.trim();
  if (!rest) return null;

  // Extract text {content} first so *N can appear before or after {text}
  let text: string | undefined;
  const textMatch = /\{([^}]*)\}/.exec(rest);
  if (textMatch) {
    text = textMatch[1];
    rest = rest.slice(0, textMatch.index) + rest.slice(textMatch.index + textMatch[0].length);
  }

  // Extract attributes [a=b c="d"]
  const attrs: Array<{ name: string; value?: string }> = [];
  rest = rest.replace(/\[([^\]]+)\]/g, (_full, inner: string) => {
    const attrRe = /([a-zA-Z0-9_:@#-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s\]]+)))?/g;
    let am: RegExpExecArray | null;
    while ((am = attrRe.exec(inner)) !== null) {
      if (am[1]) {
        attrs.push({ name: am[1], value: am[2] ?? am[3] ?? am[4] });
      }
    }
    return '';
  });

  // Extract multiplication *N
  let count = 1;
  const multMatch = /\*(\d+)/.exec(rest);
  if (multMatch?.[1]) {
    count = Math.max(1, Math.min(100, parseInt(multMatch[1], 10)));
    rest = rest.slice(0, multMatch.index) + rest.slice(multMatch.index + multMatch[0].length);
  }

  // Extract tag name, #id, .classes
  let tag = '';
  let id: string | undefined;
  const classes: string[] = [];

  const tagMatch = /^[A-Za-z][A-Za-z0-9-]*/.exec(rest);
  if (tagMatch) {
    tag = tagMatch[0];
    rest = rest.slice(tag.length);
  }

  const partRe = /([#.])([A-Za-z0-9_$-]+)/g;
  let pm: RegExpExecArray | null;
  let consumed = 0;
  while ((pm = partRe.exec(rest)) !== null) {
    if (pm[1] === '#') {
      id = pm[2];
    } else if (pm[1] === '.' && pm[2]) {
      classes.push(pm[2]);
    }
    consumed += pm[0].length;
  }

  // If there were leftover invalid chars, reject
  if (consumed !== rest.length) return null;

  if (!tag) {
    if (id || classes.length > 0 || attrs.length > 0) {
      tag = 'div';
    } else {
      return null;
    }
  }

  return { tag, id, classes, attrs, text, count, children: [] };
}

function replaceNumbering(str: string, index: number): string {
  return str.replace(/\$+/g, (dollars) => String(index).padStart(dollars.length, '0'));
}

function renderEmmetNode(node: EmmetNode, indentLevel = 0, index = 1): string {
  const indent = '  '.repeat(indentLevel);
  const results: string[] = [];

  for (let i = 1; i <= node.count; i++) {
    const idx = node.count > 1 ? i : index;
    const attrParts: string[] = [];
    if (node.id) attrParts.push(`id="${replaceNumbering(node.id, idx)}"`);
    if (node.classes.length > 0) {
      attrParts.push(
        `class="${node.classes.map((c) => replaceNumbering(c, idx)).join(' ')}"`
      );
    }
    for (const a of node.attrs) {
      if (a.value !== undefined) {
        attrParts.push(`${a.name}="${replaceNumbering(a.value, idx)}"`);
      } else {
        attrParts.push(a.name);
      }
    }

    const attrStr = attrParts.length > 0 ? ' ' + attrParts.join(' ') : '';
    const isVoid = VOID_TAGS.has(node.tag.toLowerCase());

    if (isVoid) {
      results.push(`${indent}<${node.tag}${attrStr} />`);
      continue;
    }

    const textStr = node.text !== undefined ? replaceNumbering(node.text, idx) : '';

    if (node.children.length === 0) {
      results.push(`${indent}<${node.tag}${attrStr}>${textStr}</${node.tag}>`);
    } else {
      const childLines = node.children.map((ch) => renderEmmetNode(ch, indentLevel + 1, idx));
      const inner = [
        ...(textStr ? [`${'  '.repeat(indentLevel + 1)}${textStr}`] : []),
        ...childLines,
      ].join('\n');
      results.push(`${indent}<${node.tag}${attrStr}>\n${inner}\n${indent}</${node.tag}>`);
    }
  }

  return results.join('\n');
}

function splitTopLevel(expr: string, sep: string): string[] {
  const parts: string[] = [];
  let depthBrace = 0;
  let depthBracket = 0;
  let depthParen = 0;
  let start = 0;

  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === '{') depthBrace++;
    else if (ch === '}') depthBrace = Math.max(0, depthBrace - 1);
    else if (ch === '[') depthBracket++;
    else if (ch === ']') depthBracket = Math.max(0, depthBracket - 1);
    else if (ch === '(') depthParen++;
    else if (ch === ')') depthParen = Math.max(0, depthParen - 1);
    else if (
      ch === sep &&
      depthBrace === 0 &&
      depthBracket === 0 &&
      depthParen === 0
    ) {
      parts.push(expr.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(expr.slice(start));
  return parts;
}

function parseTemplateEmmet(expr: string): EmmetNode[] | null {
  const trimmed = expr.trim();
  if (!trimmed) return null;

  // Split siblings with '+'
  const siblingParts = splitTopLevel(trimmed, '+');
  const roots: EmmetNode[] = [];

  for (const part of siblingParts) {
    const p = part.trim();
    if (!p) return null;

    // Handle grouping (...)
    if (p.startsWith('(') && p.endsWith(')')) {
      const inner = parseTemplateEmmet(p.slice(1, -1));
      if (!inner) return null;
      roots.push(...inner);
      continue;
    }

    // Split child chain with '>'
    const chain = splitTopLevel(p, '>');
    let rootNode: EmmetNode | null = null;
    let currentParent: EmmetNode | null = null;

    for (let i = 0; i < chain.length; i++) {
      const seg = chain[i]!.trim();
      if (seg.startsWith('(') && seg.endsWith(')')) {
        const inner = parseTemplateEmmet(seg.slice(1, -1));
        if (!inner || !currentParent) return null;
        currentParent.children.push(...inner);
        continue;
      }
      const node = parseSingleElement(seg);
      if (!node) return null;
      if (!rootNode) {
        rootNode = node;
      } else if (currentParent) {
        currentParent.children.push(node);
      }
      currentParent = node;
    }

    if (rootNode) roots.push(rootNode);
  }

  return roots.length > 0 ? roots : null;
}

export function expandEmmet(
  abbr: string,
  context: 'template' | 'style' = 'template'
): string | null {
  const trimmed = abbr.trim();
  if (!trimmed) return null;

  if (context === 'style') {
    return expandCssEmmet(trimmed);
  }

  // Must look like an Emmet abbreviation (not plain prose with spaces outside {} or [])
  const strippedGroups = trimmed.replace(/\{[^}]*\}|\[[^\]]*\]/g, '');
  if (/\s/.test(strippedGroups)) return null;

  const nodes = parseTemplateEmmet(trimmed);
  if (!nodes) return null;
  return nodes.map((n) => renderEmmetNode(n, 0)).join('\n');
}

function triggerEmmetExpand(view: EditorView): boolean {
  const { state } = view;
  const sel = state.selection.main;
  if (!sel.empty) return false;

  const line = state.doc.lineAt(sel.head);
  const beforeCursor = line.text.slice(0, sel.head - line.from);
  const match = /([^\s<>]+)$/.exec(beforeCursor);
  if (!match?.[1]) return false;

  const abbr = match[1];
  const doc = state.doc.toString();
  const context: 'template' | 'style' = isInsideStyleBlock(doc, sel.head)
    ? 'style'
    : 'template';

  if (context === 'template' && !isInsideTemplateBlock(doc, sel.head)) {
    return false;
  }

  const expanded = expandEmmet(abbr, context);
  if (!expanded) return false;

  const from = sel.head - abbr.length;
  // Preserve line indentation for multiline expansion
  const baseIndentMatch = /^(\s*)/.exec(line.text);
  const baseIndent = baseIndentMatch?.[1] ?? '';
  const indented = expanded
    .split('\n')
    .map((l, idx) => (idx === 0 ? l : baseIndent + l))
    .join('\n');

  view.dispatch({
    changes: { from, to: sel.head, insert: indented },
    selection: { anchor: from + indented.length },
  });
  return true;
}

export function emmetExtension(): Extension {
  return keymap.of([
    {
      key: 'Mod-e',
      run: triggerEmmetExpand,
    },
  ]);
}
