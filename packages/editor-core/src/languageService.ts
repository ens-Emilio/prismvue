import { hoverTooltip, type Tooltip } from '@codemirror/view';
import type { Extension } from '@codemirror/state';

// ---------------------------------------------------------------------------
// Types (F001, F004, F005, F006, F007, F008, F024)
// ---------------------------------------------------------------------------

export type SfcBlockType = 'template' | 'script' | 'style';

export interface SfcBlock {
  type: SfcBlockType;
  content: string;
  startOffset: number;
  endOffset: number;
  contentStartOffset: number;
  contentEndOffset: number;
  startLine: number;
  endLine: number;
  attrs: Record<string, string | boolean>;
  isSetup: boolean;
  lang?: string;
  scoped: boolean;
}

export type SymbolKind =
  | 'function'
  | 'const'
  | 'let'
  | 'var'
  | 'interface'
  | 'type'
  | 'class'
  | 'prop'
  | 'emit'
  | 'slot'
  | 'import'
  | 'component'
  | 'composable';

export interface SymbolInfo {
  name: string;
  kind: SymbolKind;
  signature: string;
  type?: string;
  jsdoc?: string;
  filePath: string;
  offset: number;
  endOffset: number;
  line: number;
  column: number;
  exported: boolean;
}

export interface PropInfo {
  name: string;
  type: string;
  required: boolean;
  defaultValue?: string;
  jsdoc?: string;
  offset: number;
}

export interface EmitInfo {
  name: string;
  payloadType?: string;
  offset: number;
}

export interface SlotInfo {
  name: string;
  propsType?: string;
  offset: number;
}

export interface ImportSpecifier {
  name: string;
  alias?: string;
  isType?: boolean;
}

export interface ImportInfo {
  source: string;
  defaultImport?: string;
  namespaceImport?: string;
  namedImports: ImportSpecifier[];
  isTypeOnly: boolean;
  isSideEffect: boolean;
  startOffset: number;
  endOffset: number;
  raw: string;
}

export interface ExportInfo {
  name: string;
  kind: SymbolKind | 'default' | 're-export';
  source?: string;
  offset: number;
}

export interface FileAnalysis {
  filePath: string;
  blocks: SfcBlock[];
  symbols: SymbolInfo[];
  props: PropInfo[];
  emits: EmitInfo[];
  slots: SlotInfo[];
  imports: ImportInfo[];
  exports: ExportInfo[];
}

export interface HoverInfo {
  symbol: string;
  signature: string;
  kind: SymbolKind | 'builtin';
  jsdoc?: string;
  filePath?: string;
  from: number;
  to: number;
}

export interface DefinitionLocation {
  filePath: string;
  offset: number;
  endOffset: number;
  line: number;
  column: number;
  symbolName: string;
}

export interface ReferenceLocation {
  filePath: string;
  offset: number;
  endOffset: number;
  line: number;
  column: number;
  preview: string;
  isDefinition: boolean;
}

export interface TextEdit {
  from: number;
  to: number;
  insert: string;
}

export interface RenameResult {
  valid: boolean;
  error?: string;
  edits: Record<string, TextEdit[]>;
  updatedFiles: Record<string, string>;
  totalRenames: number;
}

export interface LanguageDiagnostic {
  from: number;
  to: number;
  severity: 'error' | 'warning' | 'info' | 'hint';
  message: string;
  code?: string;
  source?: string;
}

export interface QuickFixAction {
  title: string;
  kind: 'quickfix' | 'source.organizeImports';
  filePath: string;
  edits: TextEdit[];
  isPreferred?: boolean;
}

// ---------------------------------------------------------------------------
// Built-in Vue 3 API Reference (for Hover F004 & Quick Fixes F008)
// ---------------------------------------------------------------------------

export const VUE_BUILTIN_APIS: Record<string, { signature: string; jsdoc: string }> = {
  ref: {
    signature: 'function ref<T>(value: T): Ref<UnwrapRef<T>>',
    jsdoc: 'Takes an inner value and returns a reactive and mutable ref object, which has a single property `.value` that points to the inner value.',
  },
  shallowRef: {
    signature: 'function shallowRef<T>(value: T): ShallowRef<T>',
    jsdoc: 'Shallow version of `ref()`. The inner value is stored and exposed as-is without deep reactivity conversion.',
  },
  reactive: {
    signature: 'function reactive<T extends object>(target: T): UnwrapNestedRefs<T>',
    jsdoc: 'Returns a reactive proxy of the object.',
  },
  readonly: {
    signature: 'function readonly<T extends object>(target: T): DeepReadonly<UnwrapNestedRefs<T>>',
    jsdoc: 'Takes an object (reactive or plain) or a ref and returns a readonly proxy to the original.',
  },
  computed: {
    signature: 'function computed<T>(getter: () => T): ComputedRef<T>',
    jsdoc: 'Takes a getter function and returns a readonly reactive ref object for the returned value from the getter.',
  },
  watch: {
    signature: 'function watch<T>(source: WatchSource<T>, cb: WatchCallback<T>, options?: WatchOptions): WatchStopHandle',
    jsdoc: 'Watches one or more reactive data sources and invokes a callback function when the sources change.',
  },
  watchEffect: {
    signature: 'function watchEffect(effect: WatchEffect, options?: WatchEffectOptions): WatchStopHandle',
    jsdoc: 'Runs a function immediately while reactively tracking its dependencies and re-runs it whenever the dependencies are changed.',
  },
  onMounted: {
    signature: 'function onMounted(hook: () => void): void',
    jsdoc: 'Registers a callback to be called after the component has been mounted.',
  },
  onUnmounted: {
    signature: 'function onUnmounted(hook: () => void): void',
    jsdoc: 'Registers a callback to be called after the component has been unmounted.',
  },
  onUpdated: {
    signature: 'function onUpdated(hook: () => void): void',
    jsdoc: 'Registers a callback to be called after the component has updated its DOM tree due to a reactive state change.',
  },
  onBeforeMount: {
    signature: 'function onBeforeMount(hook: () => void): void',
    jsdoc: 'Registers a hook to be called right before the component is to be mounted.',
  },
  onBeforeUnmount: {
    signature: 'function onBeforeUnmount(hook: () => void): void',
    jsdoc: 'Registers a hook to be called right before a component instance is to be unmounted.',
  },
  nextTick: {
    signature: 'function nextTick(callback?: () => void): Promise<void>',
    jsdoc: 'A utility for waiting for the next DOM update flush.',
  },
  provide: {
    signature: 'function provide<T>(key: InjectionKey<T> | string, value: T): void',
    jsdoc: 'Provides a value that can be injected by descendant components.',
  },
  inject: {
    signature: 'function inject<T>(key: InjectionKey<T> | string, defaultValue?: T): T | undefined',
    jsdoc: 'Injects a value provided by an ancestor component or the application.',
  },
  toRef: {
    signature: 'function toRef<T extends object, K extends keyof T>(object: T, key: K): Ref<T[K]>',
    jsdoc: 'Can be used to normalize values / refs / getters into refs or create a ref for a property on a source reactive object.',
  },
  toRefs: {
    signature: 'function toRefs<T extends object>(object: T): ToRefs<T>',
    jsdoc: 'Converts a reactive object to a plain object where each property of the resulting object is a ref pointing to the corresponding property of the original object.',
  },
  unref: {
    signature: 'function unref<T>(ref: T | Ref<T>): T',
    jsdoc: 'Returns the inner value if the argument is a ref, otherwise return the argument itself.',
  },
  defineProps: {
    signature: 'function defineProps<T>(): Readonly<T>',
    jsdoc: 'Compiler macro for declaring component props inside `<script setup>`.',
  },
  withDefaults: {
    signature: 'function withDefaults<T>(props: T, defaults: Partial<T>): T',
    jsdoc: 'Compiler macro for providing default values for type-based `defineProps` declarations.',
  },
  defineEmits: {
    signature: 'function defineEmits<T>(): EmitFn<T>',
    jsdoc: 'Compiler macro for declaring component emitted events inside `<script setup>`.',
  },
  defineSlots: {
    signature: 'function defineSlots<T>(): T',
    jsdoc: 'Compiler macro for declaring expected slot names and slot prop types inside `<script setup>`.',
  },
  defineModel: {
    signature: 'function defineModel<T>(name?: string, options?: ModelOptions): ModelRef<T>',
    jsdoc: 'Compiler macro for declaring a two-way binding prop usable with `v-model` inside `<script setup>`.',
  },
  defineExpose: {
    signature: 'function defineExpose(exposed?: Record<string, unknown>): void',
    jsdoc: 'Compiler macro for explicitly exposing properties from a `<script setup>` component.',
  },
};

// ---------------------------------------------------------------------------
// Utility helpers
// ---------------------------------------------------------------------------

export function offsetToLineCol(content: string, offset: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(offset, content.length));
  let line = 1;
  let lastNewline = -1;
  for (let i = 0; i < clamped; i++) {
    if (content.charCodeAt(i) === 10) {
      line++;
      lastNewline = i;
    }
  }
  return { line, column: clamped - lastNewline };
}

export function getWordAtOffset(
  content: string,
  offset: number
): { word: string; from: number; to: number } | null {
  if (offset < 0 || offset > content.length) return null;
  const isIdent = (ch: string) => /[A-Za-z0-9_$]/.test(ch);
  let pos = offset;
  if (pos === content.length || !isIdent(content.charAt(pos))) {
    if (pos > 0 && isIdent(content.charAt(pos - 1))) {
      pos--;
    } else {
      return null;
    }
  }
  let from = pos;
  while (from > 0 && isIdent(content.charAt(from - 1))) from--;
  let to = pos + 1;
  while (to < content.length && isIdent(content.charAt(to))) to++;
  const word = content.slice(from, to);
  if (!word || /^\d/.test(word)) return null;
  return { word, from, to };
}

function parseAttributes(attrString: string): Record<string, string | boolean> {
  const attrs: Record<string, string | boolean> = {};
  const attrRe = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(attrString)) !== null) {
    const key = m[1];
    if (!key) continue;
    const val = m[2] ?? m[3] ?? m[4];
    attrs[key] = val !== undefined ? val : true;
  }
  return attrs;
}

function extractLeadingJsDoc(content: string, offset: number): string | undefined {
  const before = content.slice(Math.max(0, offset - 1000), offset);
  const match = /\/\*\*([\s\S]*?)\*\/\s*$/.exec(before);
  if (!match || !match[1]) return undefined;
  return match[1]
    .split('\n')
    .map((line) => line.replace(/^\s*\*\s?/, '').trimEnd())
    .join('\n')
    .trim();
}

function isValidIdentifier(name: string): boolean {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name);
}

// ---------------------------------------------------------------------------
// F001: SFC Block Parser & Symbol Analyzer
// ---------------------------------------------------------------------------

export function parseSfcBlocks(content: string): SfcBlock[] {
  const blocks: SfcBlock[] = [];
  const openTagRe = /<(template|script|style)(\s[^>]*)?>/gi;
  let pos = 0;

  while (pos < content.length) {
    openTagRe.lastIndex = pos;
    const openMatch = openTagRe.exec(content);
    if (!openMatch) break;

    const tagName = (openMatch[1] ?? '').toLowerCase() as SfcBlockType;
    const attrStr = openMatch[2] ?? '';
    const startOffset = openMatch.index;
    const contentStartOffset = openMatch.index + openMatch[0].length;

    // For <template>, handle nested <template> tags properly
    let closeStart = -1;
    let closeEnd = -1;
    if (tagName === 'template') {
      let depth = 1;
      const nestedRe = /<\/?template(?:\s[^>]*)?>/gi;
      nestedRe.lastIndex = contentStartOffset;
      let nm: RegExpExecArray | null;
      while ((nm = nestedRe.exec(content)) !== null) {
        if (nm[0].startsWith('</')) {
          depth--;
          if (depth === 0) {
            closeStart = nm.index;
            closeEnd = nm.index + nm[0].length;
            break;
          }
        } else if (!nm[0].endsWith('/>')) {
          depth++;
        }
      }
    } else {
      const closeRe = new RegExp(`</${tagName}\\s*>`, 'gi');
      closeRe.lastIndex = contentStartOffset;
      const closeMatch = closeRe.exec(content);
      if (closeMatch) {
        closeStart = closeMatch.index;
        closeEnd = closeMatch.index + closeMatch[0].length;
      }
    }

    if (closeStart === -1) {
      closeStart = content.length;
      closeEnd = content.length;
    }

    const attrs = parseAttributes(attrStr);
    const startLine = offsetToLineCol(content, startOffset).line;
    const endLine = offsetToLineCol(content, closeEnd).line;

    blocks.push({
      type: tagName,
      content: content.slice(contentStartOffset, closeStart),
      startOffset,
      endOffset: closeEnd,
      contentStartOffset,
      contentEndOffset: closeStart,
      startLine,
      endLine,
      attrs,
      isSetup: attrs['setup'] === true,
      lang: typeof attrs['lang'] === 'string' ? attrs['lang'] : undefined,
      scoped: attrs['scoped'] === true,
    });

    pos = closeEnd;
  }

  return blocks;
}

export function parseImports(scriptContent: string, baseOffset = 0): ImportInfo[] {
  const imports: ImportInfo[] = [];
  const importRe =
    /^[ \t]*import\s+(type\s+)?(?:(\*\s+as\s+[A-Za-z_$][\w$]*)|([A-Za-z_$][\w$]*)(?:\s*,\s*(?:(\*\s+as\s+[A-Za-z_$][\w$]*)|(\{[^}]*\})))?|(\{[^}]*\}))\s+from\s+['"]([^'"]+)['"]\s*;?|^[ \t]*import\s+['"]([^'"]+)['"]\s*;?/gm;

  let m: RegExpExecArray | null;
  while ((m = importRe.exec(scriptContent)) !== null) {
    const raw = m[0];
    const startOffset = baseOffset + m.index;
    const endOffset = startOffset + raw.length;

    // Side-effect import: import './style.css'
    if (m[8]) {
      imports.push({
        source: m[8],
        namedImports: [],
        isTypeOnly: false,
        isSideEffect: true,
        startOffset,
        endOffset,
        raw,
      });
      continue;
    }

    const isTypeOnly = Boolean(m[1]);
    const source = m[7] ?? '';
    let defaultImport: string | undefined;
    let namespaceImport: string | undefined;
    const namedImports: ImportSpecifier[] = [];

    if (m[2]) {
      namespaceImport = m[2].replace(/^\*\s+as\s+/, '').trim();
    }
    if (m[3]) {
      defaultImport = m[3].trim();
    }
    if (m[4]) {
      namespaceImport = m[4].replace(/^\*\s+as\s+/, '').trim();
    }

    const namedBlock = m[5] ?? m[6];
    if (namedBlock) {
      const inner = namedBlock.slice(1, -1);
      for (const part of inner.split(',')) {
        const cleaned = part.trim();
        if (!cleaned) continue;
        const specMatch = /^(type\s+)?([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(
          cleaned
        );
        if (specMatch && specMatch[2]) {
          namedImports.push({
            name: specMatch[2],
            alias: specMatch[3],
            isType: Boolean(specMatch[1]) || isTypeOnly,
          });
        }
      }
    }

    imports.push({
      source,
      defaultImport,
      namespaceImport,
      namedImports,
      isTypeOnly,
      isSideEffect: false,
      startOffset,
      endOffset,
      raw,
    });
  }

  return imports;
}

function extractPropsFromScript(scriptContent: string, baseOffset: number): PropInfo[] {
  const props: PropInfo[] = [];
  const seen = new Set<string>();

  // 1. Type-based: defineProps<{ foo: string; bar?: number }>()
  const typeGenericRe = /defineProps\s*<\s*\{([\s\S]*?)\}\s*>\s*\(\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = typeGenericRe.exec(scriptContent)) !== null) {
    const body = m[1] ?? '';
    const bodyStart = baseOffset + m.index + m[0].indexOf('{') + 1;
    const propLineRe = /([A-Za-z_$][\w$]*)(\?)?\s*:\s*([^;\n,}]+)/g;
    let pm: RegExpExecArray | null;
    while ((pm = propLineRe.exec(body)) !== null) {
      const name = pm[1];
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const offset = bodyStart + pm.index;
      props.push({
        name,
        type: (pm[3] ?? 'unknown').trim(),
        required: !pm[2],
        jsdoc: extractLeadingJsDoc(scriptContent, m.index + m[0].indexOf('{') + 1 + pm.index),
        offset,
      });
    }
  }

  // 2. Runtime array: defineProps(['foo', 'bar'])
  const arrayRe = /defineProps\s*\(\s*\[([\s\S]*?)\]\s*\)/g;
  while ((m = arrayRe.exec(scriptContent)) !== null) {
    const body = m[1] ?? '';
    const bodyStart = baseOffset + m.index + m[0].indexOf('[') + 1;
    const itemRe = /['"]([A-Za-z_$][\w$]*)['"]/g;
    let im: RegExpExecArray | null;
    while ((im = itemRe.exec(body)) !== null) {
      const name = im[1];
      if (!name || seen.has(name)) continue;
      seen.add(name);
      props.push({
        name,
        type: 'unknown',
        required: false,
        offset: bodyStart + im.index,
      });
    }
  }

  // 3. Runtime object: defineProps({ title: { type: String, required: true }, count: Number })
  const objRe = /defineProps\s*\(\s*\{([\s\S]*?)\}\s*\)/g;
  while ((m = objRe.exec(scriptContent)) !== null) {
    const body = m[1] ?? '';
    const bodyStart = baseOffset + m.index + m[0].indexOf('{') + 1;
    const entryRe = /([A-Za-z_$][\w$]*)\s*:\s*(\{[^}]*\}|[A-Za-z_$][\w$]*)/g;
    let em: RegExpExecArray | null;
    while ((em = entryRe.exec(body)) !== null) {
      const name = em[1];
      if (!name || seen.has(name)) continue;
      // Ignore nested keys like type/required/default
      if (name === 'type' || name === 'required' || name === 'default' || name === 'validator') {
        continue;
      }
      seen.add(name);
      const spec = em[2] ?? 'unknown';
      let propType = spec;
      let required = false;
      let defaultValue: string | undefined;
      if (spec.startsWith('{')) {
        const tMatch = /type\s*:\s*([A-Za-z_$][\w$]*)/.exec(spec);
        if (tMatch?.[1]) propType = tMatch[1];
        const rMatch = /required\s*:\s*(true|false)/.exec(spec);
        if (rMatch?.[1] === 'true') required = true;
        const dMatch = /default\s*:\s*([^,}]+)/.exec(spec);
        if (dMatch?.[1]) defaultValue = dMatch[1].trim();
      }
      props.push({
        name,
        type: propType,
        required,
        defaultValue,
        offset: bodyStart + em.index,
      });
    }
  }

  // 4. defineModel<string>('modelValue')
  const modelRe = /defineModel(?:\s*<([^>]+)>)?\s*\(\s*(?:['"]([^'"]+)['"])?/g;
  while ((m = modelRe.exec(scriptContent)) !== null) {
    const name = m[2] || 'modelValue';
    if (seen.has(name)) continue;
    seen.add(name);
    props.push({
      name,
      type: m[1]?.trim() || 'unknown',
      required: false,
      offset: baseOffset + m.index,
    });
  }

  return props;
}

function extractEmitsFromScript(scriptContent: string, baseOffset: number): EmitInfo[] {
  const emits: EmitInfo[] = [];
  const seen = new Set<string>();

  // 1. Type-based tuple/call signature: defineEmits<{ (e: 'change', val: string): void; update: [value: number] }>()
  const genericRe = /defineEmits\s*<\s*\{([\s\S]*?)\}\s*>\s*\(\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = genericRe.exec(scriptContent)) !== null) {
    const body = m[1] ?? '';
    const bodyStart = baseOffset + m.index + m[0].indexOf('{') + 1;

    // Call signature: (e: 'click', payload: MouseEvent): void
    const callRe = /\(\s*[A-Za-z_$][\w$]*\s*:\s*['"]([^'"]+)['"]([^)]*)\)/g;
    let cm: RegExpExecArray | null;
    while ((cm = callRe.exec(body)) !== null) {
      const name = cm[1];
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const payload = cm[2]?.replace(/^\s*,\s*/, '').trim();
      emits.push({
        name,
        payloadType: payload || undefined,
        offset: bodyStart + cm.index,
      });
    }

    // Named tuple syntax (Vue 3.3+): update: [value: string]
    const tupleRe = /(?:['"]([^'"]+)['"]|([A-Za-z_$][\w$-]*))\s*:\s*\[([^\]]*)\]/g;
    let tm: RegExpExecArray | null;
    while ((tm = tupleRe.exec(body)) !== null) {
      const name = tm[1] ?? tm[2];
      if (!name || seen.has(name)) continue;
      seen.add(name);
      emits.push({
        name,
        payloadType: tm[3]?.trim() || undefined,
        offset: bodyStart + tm.index,
      });
    }
  }

  // 2. Runtime array: defineEmits(['submit', 'cancel'])
  const arrayRe = /defineEmits\s*\(\s*\[([\s\S]*?)\]\s*\)/g;
  while ((m = arrayRe.exec(scriptContent)) !== null) {
    const body = m[1] ?? '';
    const bodyStart = baseOffset + m.index + m[0].indexOf('[') + 1;
    const itemRe = /['"]([^'"]+)['"]/g;
    let im: RegExpExecArray | null;
    while ((im = itemRe.exec(body)) !== null) {
      const name = im[1];
      if (!name || seen.has(name)) continue;
      seen.add(name);
      emits.push({
        name,
        offset: bodyStart + im.index,
      });
    }
  }

  return emits;
}

function extractSlotsFromScriptAndTemplate(
  scriptContent: string,
  scriptBaseOffset: number,
  templateContent: string,
  templateBaseOffset: number
): SlotInfo[] {
  const slots: SlotInfo[] = [];
  const seen = new Set<string>();

  // 1. defineSlots<{ default(props: { msg: string }): any; header?(): any }>()
  const genericRe = /defineSlots\s*<\s*\{([\s\S]*?)\}\s*>\s*\(\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = genericRe.exec(scriptContent)) !== null) {
    const body = m[1] ?? '';
    const bodyStart = scriptBaseOffset + m.index + m[0].indexOf('{') + 1;
    const slotRe = /([A-Za-z_$][\w$-]*)\??\s*\(([^)]*)\)/g;
    let sm: RegExpExecArray | null;
    while ((sm = slotRe.exec(body)) !== null) {
      const name = sm[1];
      if (!name || seen.has(name)) continue;
      seen.add(name);
      slots.push({
        name,
        propsType: sm[2]?.trim() || undefined,
        offset: bodyStart + sm.index,
      });
    }
  }

  // 2. <slot name="header" :item="item" /> or <slot /> in <template>
  const templateSlotRe = /<slot\b([^>]*)\/?>/gi;
  while ((m = templateSlotRe.exec(templateContent)) !== null) {
    const attrsStr = m[1] ?? '';
    const nameMatch = /\bname\s*=\s*['"]([^'"]+)['"]/.exec(attrsStr);
    const name = nameMatch?.[1] ?? 'default';
    if (seen.has(name)) continue;
    seen.add(name);
    slots.push({
      name,
      offset: templateBaseOffset + m.index,
    });
  }

  return slots;
}

function extractScriptSymbols(
  filePath: string,
  fullContent: string,
  scriptContent: string,
  baseOffset: number
): { symbols: SymbolInfo[]; exports: ExportInfo[] } {
  const symbols: SymbolInfo[] = [];
  const exports: ExportInfo[] = [];

  // Functions: [export] [async] function foo<T>(a: number): string
  const fnRe =
    /^[ \t]*(export\s+)?(default\s+)?(async\s+)?function\s+([A-Za-z_$][\w$]*)\s*(<[^>]+>)?\s*\(([^)]*)\)(?:\s*:\s*([^\n{]+))?/gm;
  let m: RegExpExecArray | null;
  while ((m = fnRe.exec(scriptContent)) !== null) {
    const isExported = Boolean(m[1]);
    const isAsync = Boolean(m[3]);
    const name = m[4];
    if (!name) continue;
    const generics = m[5] ?? '';
    const params = (m[6] ?? '').trim();
    const ret = m[7]?.trim();
    const offset = baseOffset + m.index + m[0].indexOf(name);
    const loc = offsetToLineCol(fullContent, offset);
    const kind: SymbolKind = name.startsWith('use') && name.length > 3 ? 'composable' : 'function';
    const sig = `${isAsync ? 'async ' : ''}function ${name}${generics}(${params})${ret ? `: ${ret}` : ''}`;
    symbols.push({
      name,
      kind,
      signature: sig,
      type: ret,
      jsdoc: extractLeadingJsDoc(fullContent, baseOffset + m.index),
      filePath,
      offset,
      endOffset: offset + name.length,
      line: loc.line,
      column: loc.column,
      exported: isExported,
    });
    if (isExported) {
      exports.push({ name, kind, offset });
    }
  }

  // Variables: [export] const|let|var name[: Type] = expr
  const varRe =
    /^[ \t]*(export\s+)?(const|let|var)\s+([A-Za-z_$][\w$]*)(?:\s*:\s*([^=\n]+))?\s*=\s*([^\n;]+)/gm;
  while ((m = varRe.exec(scriptContent)) !== null) {
    const isExported = Boolean(m[1]);
    const decl = m[2] as 'const' | 'let' | 'var';
    const name = m[3];
    if (!name) continue;
    const explicitType = m[4]?.trim();
    const rhs = (m[5] ?? '').trim();
    const offset = baseOffset + m.index + m[0].indexOf(name);
    const loc = offsetToLineCol(fullContent, offset);

    // Infer Vue reactive types when explicit type is omitted
    let inferredType = explicitType;
    if (!inferredType) {
      const refMatch = /^(?:shallowRef|ref)\s*(?:<([^>]+)>)?\s*\(([^)]*)\)/.exec(rhs);
      if (refMatch) {
        inferredType = `Ref<${refMatch[1] ?? inferPrimitiveType(refMatch[2] ?? '')}>`;
      } else if (/^computed\s*(?:<([^>]+)>)?\s*\(/.exec(rhs)) {
        const cm = /^computed\s*(?:<([^>]+)>)?\s*\(/.exec(rhs);
        inferredType = `ComputedRef<${cm?.[1] ?? 'unknown'}>`;
      } else if (/^reactive\s*(?:<([^>]+)>)?\s*\(/.exec(rhs)) {
        const rm = /^reactive\s*(?:<([^>]+)>)?\s*\(/.exec(rhs);
        inferredType = rm?.[1] ?? 'Reactive<object>';
      } else if (/^(?:async\s*)?\([^)]*\)\s*(?::\s*[^=]+)?=>/.test(rhs)) {
        inferredType = rhs.split('{')[0]?.trim() ?? '() => void';
      } else {
        inferredType = inferPrimitiveType(rhs);
      }
    }

    const kind: SymbolKind =
      name.startsWith('use') && name.length > 3 && rhs.includes('=>') ? 'composable' : decl;

    symbols.push({
      name,
      kind,
      signature: `${decl} ${name}: ${inferredType}`,
      type: inferredType,
      jsdoc: extractLeadingJsDoc(fullContent, baseOffset + m.index),
      filePath,
      offset,
      endOffset: offset + name.length,
      line: loc.line,
      column: loc.column,
      exported: isExported,
    });
    if (isExported) {
      exports.push({ name, kind, offset });
    }
  }

  // Interfaces: [export] interface Name { ... }
  const ifaceRe = /^[ \t]*(export\s+)?interface\s+([A-Za-z_$][\w$]*)(\s*<[^>]+>)?/gm;
  while ((m = ifaceRe.exec(scriptContent)) !== null) {
    const isExported = Boolean(m[1]);
    const name = m[2];
    if (!name) continue;
    const offset = baseOffset + m.index + m[0].indexOf(name);
    const loc = offsetToLineCol(fullContent, offset);
    symbols.push({
      name,
      kind: 'interface',
      signature: `interface ${name}${m[3] ?? ''}`,
      jsdoc: extractLeadingJsDoc(fullContent, baseOffset + m.index),
      filePath,
      offset,
      endOffset: offset + name.length,
      line: loc.line,
      column: loc.column,
      exported: isExported,
    });
    if (isExported) {
      exports.push({ name, kind: 'interface', offset });
    }
  }

  // Type aliases: [export] type Name = ...
  const typeRe = /^[ \t]*(export\s+)?type\s+([A-Za-z_$][\w$]*)(\s*<[^>]+>)?\s*=\s*([^\n;]+)/gm;
  while ((m = typeRe.exec(scriptContent)) !== null) {
    const isExported = Boolean(m[1]);
    const name = m[2];
    if (!name) continue;
    const offset = baseOffset + m.index + m[0].indexOf(name);
    const loc = offsetToLineCol(fullContent, offset);
    const rhs = (m[4] ?? '').trim();
    symbols.push({
      name,
      kind: 'type',
      signature: `type ${name}${m[3] ?? ''} = ${rhs}`,
      type: rhs,
      jsdoc: extractLeadingJsDoc(fullContent, baseOffset + m.index),
      filePath,
      offset,
      endOffset: offset + name.length,
      line: loc.line,
      column: loc.column,
      exported: isExported,
    });
    if (isExported) {
      exports.push({ name, kind: 'type', offset });
    }
  }

  // Classes: [export] class Name
  const classRe = /^[ \t]*(export\s+)?(default\s+)?class\s+([A-Za-z_$][\w$]*)/gm;
  while ((m = classRe.exec(scriptContent)) !== null) {
    const isExported = Boolean(m[1]);
    const name = m[3];
    if (!name) continue;
    const offset = baseOffset + m.index + m[0].indexOf(name);
    const loc = offsetToLineCol(fullContent, offset);
    symbols.push({
      name,
      kind: 'class',
      signature: `class ${name}`,
      jsdoc: extractLeadingJsDoc(fullContent, baseOffset + m.index),
      filePath,
      offset,
      endOffset: offset + name.length,
      line: loc.line,
      column: loc.column,
      exported: isExported,
    });
    if (isExported) {
      exports.push({ name, kind: 'class', offset });
    }
  }

  // Named export list: export { a, b } [from './mod']
  const exportListRe = /^[ \t]*export\s*\{([^}]+)\}(?:\s*from\s*['"]([^'"]+)['"])?/gm;
  while ((m = exportListRe.exec(scriptContent)) !== null) {
    const items = (m[1] ?? '').split(',');
    const source = m[2];
    for (const item of items) {
      const cleaned = item.trim();
      if (!cleaned) continue;
      const parts = cleaned.split(/\s+as\s+/);
      const exportedName = (parts[1] ?? parts[0] ?? '').trim();
      if (!exportedName) continue;
      exports.push({
        name: exportedName,
        kind: source ? 're-export' : 'const',
        source,
        offset: baseOffset + m.index,
      });
    }
  }

  return { symbols, exports };
}

function inferPrimitiveType(expr: string): string {
  const trimmed = expr.trim();
  if (/^['"`]/.test(trimmed)) return 'string';
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return 'number';
  if (trimmed === 'true' || trimmed === 'false') return 'boolean';
  if (trimmed === 'null') return 'null';
  if (trimmed.startsWith('[')) return 'unknown[]';
  if (trimmed.startsWith('{')) return 'Record<string, unknown>';
  return 'unknown';
}

export function analyzeFile(filePath: string, content: string): FileAnalysis {
  const isVue = filePath.endsWith('.vue');
  const blocks = isVue ? parseSfcBlocks(content) : [];
  const symbols: SymbolInfo[] = [];
  const props: PropInfo[] = [];
  const emits: EmitInfo[] = [];
  const slots: SlotInfo[] = [];
  const imports: ImportInfo[] = [];
  const exports: ExportInfo[] = [];

  if (isVue) {
    const scriptBlocks = blocks.filter((b) => b.type === 'script');
    const templateBlock = blocks.find((b) => b.type === 'template');

    for (const sb of scriptBlocks) {
      imports.push(...parseImports(sb.content, sb.contentStartOffset));
      const { symbols: s, exports: e } = extractScriptSymbols(
        filePath,
        content,
        sb.content,
        sb.contentStartOffset
      );
      symbols.push(...s);
      exports.push(...e);
      props.push(...extractPropsFromScript(sb.content, sb.contentStartOffset));
      emits.push(...extractEmitsFromScript(sb.content, sb.contentStartOffset));
    }

    const firstScript = scriptBlocks[0];
    slots.push(
      ...extractSlotsFromScriptAndTemplate(
        firstScript?.content ?? '',
        firstScript?.contentStartOffset ?? 0,
        templateBlock?.content ?? '',
        templateBlock?.contentStartOffset ?? 0
      )
    );

    // Register props as symbols too so hover/definition finds them
    for (const prop of props) {
      const loc = offsetToLineCol(content, prop.offset);
      symbols.push({
        name: prop.name,
        kind: 'prop',
        signature: `(prop) ${prop.name}${prop.required ? '' : '?'}: ${prop.type}`,
        type: prop.type,
        jsdoc: prop.jsdoc,
        filePath,
        offset: prop.offset,
        endOffset: prop.offset + prop.name.length,
        line: loc.line,
        column: loc.column,
        exported: true,
      });
    }

    // Default export for Vue SFC component
    const baseName = filePath.split('/').pop()?.replace(/\.vue$/, '') ?? 'Component';
    exports.push({
      name: baseName,
      kind: 'default',
      offset: 0,
    });
  } else {
    imports.push(...parseImports(content, 0));
    const { symbols: s, exports: e } = extractScriptSymbols(filePath, content, content, 0);
    symbols.push(...s);
    exports.push(...e);
  }

  return {
    filePath,
    blocks,
    symbols,
    props,
    emits,
    slots,
    imports,
    exports,
  };
}

// ---------------------------------------------------------------------------
// Module path resolution in VFS
// ---------------------------------------------------------------------------

export function resolveImportPath(
  files: Record<string, string>,
  fromFilePath: string,
  specifier: string
): string | null {
  if (!specifier.startsWith('.') && !specifier.startsWith('@/') && !specifier.startsWith('/')) {
    return null;
  }

  let normalizedBase: string;
  if (specifier.startsWith('@/')) {
    normalizedBase = 'src/' + specifier.slice(2);
  } else if (specifier.startsWith('/')) {
    normalizedBase = specifier.slice(1);
  } else {
    const dirParts = fromFilePath.replace(/^\//, '').split('/');
    dirParts.pop();
    const specParts = specifier.split('/');
    for (const part of specParts) {
      if (part === '.' || part === '') continue;
      if (part === '..') {
        dirParts.pop();
      } else {
        dirParts.push(part);
      }
    }
    normalizedBase = dirParts.join('/');
  }

  const candidates = [
    normalizedBase,
    '/' + normalizedBase,
    `${normalizedBase}.ts`,
    `/${normalizedBase}.ts`,
    `${normalizedBase}.tsx`,
    `/${normalizedBase}.tsx`,
    `${normalizedBase}.js`,
    `/${normalizedBase}.js`,
    `${normalizedBase}.vue`,
    `/${normalizedBase}.vue`,
    `${normalizedBase}/index.ts`,
    `/${normalizedBase}/index.ts`,
    `${normalizedBase}/index.js`,
    `/${normalizedBase}/index.js`,
  ];

  for (const candidate of candidates) {
    if (Object.prototype.hasOwnProperty.call(files, candidate)) {
      return candidate;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// F004: Hover Tooltips
// ---------------------------------------------------------------------------

export function getHoverInfo(
  files: Record<string, string>,
  filePath: string,
  offset: number
): HoverInfo | null {
  const content = files[filePath];
  if (content === undefined) return null;

  const token = getWordAtOffset(content, offset);
  if (!token) return null;

  const analysis = analyzeFile(filePath, content);

  // 1. Local symbol
  const localSym = analysis.symbols.find((s) => s.name === token.word);
  if (localSym) {
    return {
      symbol: localSym.name,
      signature: localSym.signature,
      kind: localSym.kind,
      jsdoc: localSym.jsdoc,
      filePath,
      from: token.from,
      to: token.to,
    };
  }

  // 2. Imported symbol from another VFS file
  for (const imp of analysis.imports) {
    if (imp.defaultImport === token.word) {
      const targetPath = resolveImportPath(files, filePath, imp.source);
      if (targetPath && files[targetPath] !== undefined) {
        if (targetPath.endsWith('.vue')) {
          const targetAnalysis = analyzeFile(targetPath, files[targetPath]);
          const propsSummary = targetAnalysis.props
            .map((p) => `${p.name}${p.required ? '' : '?'}: ${p.type}`)
            .join('; ');
          return {
            symbol: token.word,
            signature: `component ${token.word}${propsSummary ? `({ ${propsSummary} })` : ''}`,
            kind: 'component',
            jsdoc: `Vue SFC component imported from \`${imp.source}\``,
            filePath: targetPath,
            from: token.from,
            to: token.to,
          };
        }
        const targetAnalysis = analyzeFile(targetPath, files[targetPath]);
        const targetSym = targetAnalysis.symbols[0];
        if (targetSym) {
          return {
            symbol: token.word,
            signature: targetSym.signature,
            kind: targetSym.kind,
            jsdoc: targetSym.jsdoc,
            filePath: targetPath,
            from: token.from,
            to: token.to,
          };
        }
      }
    }

    const namedMatch = imp.namedImports.find(
      (n) => (n.alias ?? n.name) === token.word
    );
    if (namedMatch) {
      const targetPath = resolveImportPath(files, filePath, imp.source);
      if (targetPath && files[targetPath] !== undefined) {
        const targetAnalysis = analyzeFile(targetPath, files[targetPath]);
        const targetSym = targetAnalysis.symbols.find((s) => s.name === namedMatch.name);
        if (targetSym) {
          return {
            symbol: token.word,
            signature: targetSym.signature,
            kind: targetSym.kind,
            jsdoc: targetSym.jsdoc,
            filePath: targetPath,
            from: token.from,
            to: token.to,
          };
        }
      }
    }
  }

  // 3. Built-in Vue 3 APIs
  const builtin = VUE_BUILTIN_APIS[token.word];
  if (builtin) {
    return {
      symbol: token.word,
      signature: builtin.signature,
      kind: 'builtin',
      jsdoc: builtin.jsdoc,
      from: token.from,
      to: token.to,
    };
  }

  return null;
}

export function hoverTooltipExtension(
  getFiles: () => Record<string, string>,
  getFilePath: () => string
): Extension {
  return hoverTooltip((view, pos): Tooltip | null => {
    const files = getFiles();
    const filePath = getFilePath();
    // Ensure current editor content is up to date
    const currentFiles = { ...files, [filePath]: view.state.doc.toString() };
    const info = getHoverInfo(currentFiles, filePath, pos);
    if (!info) return null;

    return {
      pos: info.from,
      end: info.to,
      above: true,
      create() {
        const dom = document.createElement('div');
        dom.className = 'cm-prismvue-hover';
        dom.style.padding = '6px 10px';
        dom.style.maxWidth = '420px';
        dom.style.fontFamily = 'monospace';
        dom.style.fontSize = '12px';

        const sigEl = document.createElement('div');
        sigEl.className = 'cm-prismvue-hover-sig';
        sigEl.textContent = info.signature;
        sigEl.style.fontWeight = '600';
        dom.appendChild(sigEl);

        if (info.jsdoc) {
          const docEl = document.createElement('div');
          docEl.className = 'cm-prismvue-hover-doc';
          docEl.textContent = info.jsdoc;
          docEl.style.marginTop = '4px';
          docEl.style.fontFamily = 'sans-serif';
          docEl.style.opacity = '0.85';
          dom.appendChild(docEl);
        }

        return { dom };
      },
    };
  });
}

// ---------------------------------------------------------------------------
// F005: Go to Definition
// ---------------------------------------------------------------------------

export function getDefinition(
  files: Record<string, string>,
  filePath: string,
  offset: number
): DefinitionLocation | null {
  const content = files[filePath];
  if (content === undefined) return null;

  const analysis = analyzeFile(filePath, content);

  // Check if cursor is inside an import path string
  for (const imp of analysis.imports) {
    if (offset >= imp.startOffset && offset <= imp.endOffset) {
      const sourceIdx = imp.raw.indexOf(imp.source);
      if (sourceIdx !== -1) {
        const strStart = imp.startOffset + sourceIdx;
        const strEnd = strStart + imp.source.length;
        if (offset >= strStart && offset <= strEnd) {
          const targetPath = resolveImportPath(files, filePath, imp.source);
          if (targetPath) {
            return {
              filePath: targetPath,
              offset: 0,
              endOffset: 0,
              line: 1,
              column: 1,
              symbolName: imp.source,
            };
          }
        }
      }
    }
  }

  const token = getWordAtOffset(content, offset);
  if (!token) return null;

  // 1. Check imported symbols first (so clicking on an imported component or composable jumps to target file)
  for (const imp of analysis.imports) {
    if (imp.defaultImport === token.word || imp.namespaceImport === token.word) {
      const targetPath = resolveImportPath(files, filePath, imp.source);
      if (targetPath && files[targetPath] !== undefined) {
        return {
          filePath: targetPath,
          offset: 0,
          endOffset: 0,
          line: 1,
          column: 1,
          symbolName: token.word,
        };
      }
    }

    const named = imp.namedImports.find((n) => (n.alias ?? n.name) === token.word);
    if (named) {
      const targetPath = resolveImportPath(files, filePath, imp.source);
      if (targetPath && files[targetPath] !== undefined) {
        const targetAnalysis = analyzeFile(targetPath, files[targetPath]);
        const targetSym = targetAnalysis.symbols.find((s) => s.name === named.name);
        if (targetSym) {
          return {
            filePath: targetPath,
            offset: targetSym.offset,
            endOffset: targetSym.endOffset,
            line: targetSym.line,
            column: targetSym.column,
            symbolName: targetSym.name,
          };
        }
        return {
          filePath: targetPath,
          offset: 0,
          endOffset: 0,
          line: 1,
          column: 1,
          symbolName: named.name,
        };
      }
    }
  }

  // 2. Check local symbols (also handles kebab-case component tags in <template> like <my-button> -> MyButton)
  const localSym = analysis.symbols.find((s) => s.name === token.word);
  if (localSym) {
    return {
      filePath,
      offset: localSym.offset,
      endOffset: localSym.endOffset,
      line: localSym.line,
      column: localSym.column,
      symbolName: localSym.name,
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// F006: Find All References
// ---------------------------------------------------------------------------

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function findAllReferences(
  files: Record<string, string>,
  filePath: string,
  symbolName: string
): ReferenceLocation[] {
  if (!symbolName || !isValidIdentifier(symbolName)) return [];

  const refs: ReferenceLocation[] = [];
  const wordRe = new RegExp(`\\b${escapeRegExp(symbolName)}\\b`, 'g');

  // Determine which files are relevant:
  // Always include filePath + any file that imports from filePath or exports/references symbolName
  const targetAnalysis = files[filePath] ? analyzeFile(filePath, files[filePath]) : null;
  const isExported =
    targetAnalysis?.exports.some((e) => e.name === symbolName) ||
    targetAnalysis?.symbols.some((s) => s.name === symbolName && s.exported) ||
    filePath.endsWith('.vue');

  // Also check if symbolName is imported from another file
  let definingFile = filePath;
  if (targetAnalysis) {
    for (const imp of targetAnalysis.imports) {
      const hasSym =
        imp.defaultImport === symbolName ||
        imp.namedImports.some((n) => (n.alias ?? n.name) === symbolName);
      if (hasSym) {
        const resolved = resolveImportPath(files, filePath, imp.source);
        if (resolved) {
          definingFile = resolved;
          break;
        }
      }
    }
  }

  const candidateFiles = new Set<string>([filePath, definingFile]);
  if (isExported || definingFile !== filePath) {
    for (const [fPath, fContent] of Object.entries(files)) {
      if (candidateFiles.has(fPath)) continue;
      if (fContent.includes(symbolName)) {
        const fa = analyzeFile(fPath, fContent);
        const importsDefining = fa.imports.some((imp) => {
          const resolved = resolveImportPath(files, fPath, imp.source);
          return resolved === definingFile || resolved === filePath;
        });
        if (importsDefining) {
          candidateFiles.add(fPath);
        }
      }
    }
  }

  for (const fPath of candidateFiles) {
    const content = files[fPath];
    if (content === undefined) continue;
    const analysis = analyzeFile(fPath, content);
    const defOffsets = new Set(
      analysis.symbols.filter((s) => s.name === symbolName).map((s) => s.offset)
    );
    const lines = content.split('\n');

    wordRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = wordRe.exec(content)) !== null) {
      const offset = m.index;
      // Skip single-line comments
      const loc = offsetToLineCol(content, offset);
      const lineText = lines[loc.line - 1] ?? '';
      const commentIdx = lineText.indexOf('//');
      if (commentIdx !== -1 && loc.column - 1 > commentIdx) {
        continue;
      }

      refs.push({
        filePath: fPath,
        offset,
        endOffset: offset + symbolName.length,
        line: loc.line,
        column: loc.column,
        preview: lineText.trim(),
        isDefinition: defOffsets.has(offset),
      });
    }
  }

  return refs;
}

// ---------------------------------------------------------------------------
// F007: Rename Symbol (Multi-file)
// ---------------------------------------------------------------------------

export function applyTextEdits(content: string, edits: TextEdit[]): string {
  const sorted = [...edits].sort((a, b) => b.from - a.from);
  let result = content;
  for (const edit of sorted) {
    result = result.slice(0, edit.from) + edit.insert + result.slice(edit.to);
  }
  return result;
}

export function renameSymbol(
  files: Record<string, string>,
  filePath: string,
  oldName: string,
  newName: string
): RenameResult {
  if (!isValidIdentifier(oldName)) {
    return {
      valid: false,
      error: `Invalid source identifier: "${oldName}"`,
      edits: {},
      updatedFiles: { ...files },
      totalRenames: 0,
    };
  }
  if (!isValidIdentifier(newName)) {
    return {
      valid: false,
      error: `Invalid target identifier: "${newName}"`,
      edits: {},
      updatedFiles: { ...files },
      totalRenames: 0,
    };
  }
  if (oldName === newName) {
    return {
      valid: true,
      edits: {},
      updatedFiles: { ...files },
      totalRenames: 0,
    };
  }

  const refs = findAllReferences(files, filePath, oldName);
  const edits: Record<string, TextEdit[]> = {};
  const updatedFiles: Record<string, string> = { ...files };

  for (const ref of refs) {
    if (!edits[ref.filePath]) {
      edits[ref.filePath] = [];
    }
    edits[ref.filePath]!.push({
      from: ref.offset,
      to: ref.endOffset,
      insert: newName,
    });
  }

  for (const [fPath, fileEdits] of Object.entries(edits)) {
    const original = files[fPath];
    if (original !== undefined) {
      updatedFiles[fPath] = applyTextEdits(original, fileEdits);
    }
  }

  return {
    valid: true,
    edits,
    updatedFiles,
    totalRenames: refs.length,
  };
}

// ---------------------------------------------------------------------------
// F008: Quick Fixes / Code Actions
// ---------------------------------------------------------------------------

function computeRelativeImport(fromPath: string, toPath: string): string {
  const fromParts = fromPath.replace(/^\//, '').split('/');
  fromParts.pop();
  const toParts = toPath.replace(/^\//, '').split('/');

  let common = 0;
  while (
    common < fromParts.length &&
    common < toParts.length - 1 &&
    fromParts[common] === toParts[common]
  ) {
    common++;
  }

  const upCount = fromParts.length - common;
  const relParts = [
    ...(upCount === 0 ? ['.'] : Array(upCount).fill('..')),
    ...toParts.slice(common),
  ];

  let rel = relParts.join('/');
  if (rel.endsWith('.ts') || rel.endsWith('.tsx')) {
    rel = rel.replace(/\.tsx?$/, '');
  }
  return rel;
}

function createImportEdit(
  content: string,
  filePath: string,
  symbolName: string,
  moduleSource: string,
  isDefault: boolean
): TextEdit {
  const analysis = analyzeFile(filePath, content);
  const scriptBlock = analysis.blocks.find((b) => b.type === 'script');
  const insertBase = scriptBlock ? scriptBlock.contentStartOffset : 0;

  // If there's already an import from moduleSource, merge named import into it
  if (!isDefault) {
    const existing = analysis.imports.find(
      (i) => i.source === moduleSource && !i.isSideEffect && !i.namespaceImport
    );
    if (existing) {
      if (existing.namedImports.length > 0) {
        const closeBraceIdx = existing.raw.lastIndexOf('}');
        if (closeBraceIdx !== -1) {
          const insertPos = existing.startOffset + closeBraceIdx;
          return {
            from: insertPos,
            to: insertPos,
            insert: `, ${symbolName} `,
          };
        }
      }
    }
  }

  const importStmt = isDefault
    ? `import ${symbolName} from '${moduleSource}';\n`
    : `import { ${symbolName} } from '${moduleSource}';\n`;

  // Insert after last existing import, or at start of script block
  const lastImport = analysis.imports[analysis.imports.length - 1];
  if (lastImport) {
    const pos = lastImport.endOffset;
    const needsLeadingNewline = content.charAt(pos) !== '\n';
    return {
      from: pos,
      to: pos,
      insert: (needsLeadingNewline ? '\n' : '\n') + importStmt.trimEnd(),
    };
  }

  const prefix = insertBase > 0 && content.charAt(insertBase) !== '\n' ? '\n' : '\n';
  return {
    from: insertBase,
    to: insertBase,
    insert: insertBase > 0 ? `${prefix}${importStmt}` : importStmt,
  };
}

export function getQuickFixes(
  files: Record<string, string>,
  filePath: string,
  diagnostics: LanguageDiagnostic[]
): QuickFixAction[] {
  const content = files[filePath];
  if (content === undefined) return [];

  const actions: QuickFixAction[] = [];

  for (const diag of diagnostics) {
    // 1. Missing identifier / import: "Cannot find name 'ref'" or "'MyComp' is not defined"
    const missingMatch =
      /Cannot find name ['"`]([A-Za-z_$][\w$]*)['"`]|['"`]([A-Za-z_$][\w$]*)['"`] is not defined/i.exec(
        diag.message
      );
    if (missingMatch) {
      const symName = missingMatch[1] ?? missingMatch[2];
      if (symName) {
        // Check Vue built-ins (exclude compiler macros which don't need imports)
        const macros = new Set([
          'defineProps',
          'withDefaults',
          'defineEmits',
          'defineSlots',
          'defineModel',
          'defineExpose',
        ]);
        if (VUE_BUILTIN_APIS[symName] && !macros.has(symName)) {
          actions.push({
            title: `Import '${symName}' from 'vue'`,
            kind: 'quickfix',
            filePath,
            edits: [createImportEdit(content, filePath, symName, 'vue', false)],
            isPreferred: true,
          });
        }

        // Check other files in VFS
        for (const [otherPath, otherContent] of Object.entries(files)) {
          if (otherPath === filePath) continue;
          const otherAnalysis = analyzeFile(otherPath, otherContent);
          const exported = otherAnalysis.exports.find((e) => e.name === symName);
          if (exported) {
            const relPath = computeRelativeImport(filePath, otherPath);
            const isDefault = exported.kind === 'default';
            actions.push({
              title: `Import '${symName}' from '${relPath}'`,
              kind: 'quickfix',
              filePath,
              edits: [createImportEdit(content, filePath, symName, relPath, isDefault)],
              isPreferred: actions.length === 0,
            });
          }
        }
      }
    }

    // 2. Unused variable -> prefix with _
    const unusedMatch =
      /['"`]([A-Za-z_$][\w$]*)['"`] is declared but (?:its value is )?never (?:read|used)/i.exec(
        diag.message
      );
    if (unusedMatch?.[1]) {
      const varName = unusedMatch[1];
      if (!varName.startsWith('_')) {
        actions.push({
          title: `Prefix '${varName}' with underscore ('_${varName}')`,
          kind: 'quickfix',
          filePath,
          edits: [
            {
              from: diag.from,
              to: diag.to,
              insert: `_${varName}`,
            },
          ],
        });
      }
    }

    // 3. Missing lang="ts" on <script setup>
    if (/lang="ts"|TypeScript syntax/i.test(diag.message)) {
      const scriptTagMatch = /<script(\s+setup)?\s*>/.exec(content);
      if (scriptTagMatch) {
        const insertPos = scriptTagMatch.index + scriptTagMatch[0].length - 1;
        actions.push({
          title: 'Add lang="ts" to <script> block',
          kind: 'quickfix',
          filePath,
          edits: [{ from: insertPos, to: insertPos, insert: ' lang="ts"' }],
          isPreferred: true,
        });
      }
    }
  }

  return actions;
}

// ---------------------------------------------------------------------------
// F024: Organize Imports
// ---------------------------------------------------------------------------

function getImportGroupPriority(source: string): number {
  if (source.startsWith('@/')) return 1;
  if (source.startsWith('./') || source.startsWith('../')) return 2;
  return 0; // external packages first
}

function isSymbolUsed(name: string, codeWithoutImports: string): boolean {
  const re = new RegExp(`\\b${escapeRegExp(name)}\\b`);
  if (re.test(codeWithoutImports)) return true;
  // Also check kebab-case usage in Vue templates (e.g., MyButton -> <my-button>)
  const kebab = name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
  if (kebab !== name.toLowerCase()) {
    const kebabRe = new RegExp(`</?${escapeRegExp(kebab)}\\b`, 'i');
    if (kebabRe.test(codeWithoutImports)) return true;
  }
  return false;
}

function organizeScriptImports(scriptContent: string, extraUsageContext = ''): string {
  const imports = parseImports(scriptContent, 0);
  if (imports.length === 0) return scriptContent;

  // Build script body with all import statements stripped to detect usage accurately
  let bodyWithoutImports = scriptContent;
  const sortedByEnd = [...imports].sort((a, b) => b.startOffset - a.startOffset);
  for (const imp of sortedByEnd) {
    let end = imp.endOffset;
    if (bodyWithoutImports.charAt(end) === '\n') end++;
    bodyWithoutImports = bodyWithoutImports.slice(0, imp.startOffset) + bodyWithoutImports.slice(end);
  }

  const usagePool = bodyWithoutImports + '\n' + extraUsageContext;

  // Group and merge imports by source + isTypeOnly
  const sideEffects: string[] = [];
  const merged = new Map<
    string,
    {
      source: string;
      isTypeOnly: boolean;
      defaultImport?: string;
      namespaceImport?: string;
      named: Map<string, ImportSpecifier>;
    }
  >();

  for (const imp of imports) {
    if (imp.isSideEffect) {
      if (!sideEffects.includes(imp.source)) {
        sideEffects.push(imp.source);
      }
      continue;
    }

    const key = `${imp.source}::${imp.isTypeOnly ? 'type' : 'value'}`;
    let entry = merged.get(key);
    if (!entry) {
      entry = {
        source: imp.source,
        isTypeOnly: imp.isTypeOnly,
        named: new Map(),
      };
      merged.set(key, entry);
    }

    if (imp.defaultImport && isSymbolUsed(imp.defaultImport, usagePool)) {
      entry.defaultImport = imp.defaultImport;
    }
    if (imp.namespaceImport && isSymbolUsed(imp.namespaceImport, usagePool)) {
      entry.namespaceImport = imp.namespaceImport;
    }
    for (const spec of imp.namedImports) {
      const localName = spec.alias ?? spec.name;
      if (isSymbolUsed(localName, usagePool)) {
        entry.named.set(`${spec.name}:${spec.alias ?? ''}`, spec);
      }
    }
  }

  // Format merged imports
  const entries = Array.from(merged.values()).filter(
    (e) => e.defaultImport || e.namespaceImport || e.named.size > 0
  );

  entries.sort((a, b) => {
    const ga = getImportGroupPriority(a.source);
    const gb = getImportGroupPriority(b.source);
    if (ga !== gb) return ga - gb;
    if (a.source !== b.source) return a.source.localeCompare(b.source);
    return Number(a.isTypeOnly) - Number(b.isTypeOnly);
  });

  const formattedLines: string[] = [];
  let lastGroup: number | null = null;

  for (const entry of entries) {
    const group = getImportGroupPriority(entry.source);
    if (lastGroup !== null && group !== lastGroup) {
      formattedLines.push('');
    }
    lastGroup = group;

    const parts: string[] = [];
    if (entry.defaultImport) {
      parts.push(entry.defaultImport);
    }
    if (entry.namespaceImport) {
      parts.push(`* as ${entry.namespaceImport}`);
    }
    if (entry.named.size > 0) {
      const sortedSpecs = Array.from(entry.named.values()).sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      const specStrings = sortedSpecs.map((s) => {
        const typePrefix = !entry.isTypeOnly && s.isType ? 'type ' : '';
        return s.alias ? `${typePrefix}${s.name} as ${s.alias}` : `${typePrefix}${s.name}`;
      });
      parts.push(`{ ${specStrings.join(', ')} }`);
    }

    const typeKw = entry.isTypeOnly ? 'type ' : '';
    formattedLines.push(`import ${typeKw}${parts.join(', ')} from '${entry.source}';`);
  }

  if (sideEffects.length > 0) {
    if (formattedLines.length > 0) formattedLines.push('');
    for (const se of sideEffects) {
      formattedLines.push(`import '${se}';`);
    }
  }

  const trimmedBody = bodyWithoutImports.replace(/^\s*\n/, '');
  if (formattedLines.length === 0) {
    return trimmedBody;
  }

  const leadingNewline = scriptContent.startsWith('\n') ? '\n' : '';
  return `${leadingNewline}${formattedLines.join('\n')}\n\n${trimmedBody}`;
}

export function organizeImports(content: string): string {
  const blocks = parseSfcBlocks(content);
  const scriptBlocks = blocks.filter((b) => b.type === 'script');

  if (scriptBlocks.length === 0) {
    return organizeScriptImports(content);
  }

  const templateBlock = blocks.find((b) => b.type === 'template');
  const templateContent = templateBlock?.content ?? '';

  // Apply from last script block to first so offsets stay valid
  let result = content;
  for (let i = scriptBlocks.length - 1; i >= 0; i--) {
    const sb = scriptBlocks[i]!;
    const organized = organizeScriptImports(sb.content, templateContent);
    result =
      result.slice(0, sb.contentStartOffset) +
      organized +
      result.slice(sb.contentEndOffset);
  }

  return result;
}

// ---------------------------------------------------------------------------
// VueLanguageService Class (Stateful wrapper over VFS)
// ---------------------------------------------------------------------------

export class VueLanguageService {
  private files: Record<string, string>;
  private cache = new Map<string, { content: string; analysis: FileAnalysis }>();

  constructor(initialFiles: Record<string, string> = {}) {
    this.files = { ...initialFiles };
  }

  updateFiles(files: Record<string, string>): void {
    this.files = { ...files };
  }

  updateFile(filePath: string, content: string): void {
    this.files[filePath] = content;
    this.cache.delete(filePath);
  }

  getFiles(): Record<string, string> {
    return this.files;
  }

  analyze(filePath: string): FileAnalysis | null {
    const content = this.files[filePath];
    if (content === undefined) return null;
    const cached = this.cache.get(filePath);
    if (cached && cached.content === content) {
      return cached.analysis;
    }
    const analysis = analyzeFile(filePath, content);
    this.cache.set(filePath, { content, analysis });
    return analysis;
  }

  getHoverInfo(filePath: string, offset: number): HoverInfo | null {
    return getHoverInfo(this.files, filePath, offset);
  }

  getDefinition(filePath: string, offset: number): DefinitionLocation | null {
    return getDefinition(this.files, filePath, offset);
  }

  findAllReferences(filePath: string, symbolName: string): ReferenceLocation[] {
    return findAllReferences(this.files, filePath, symbolName);
  }

  renameSymbol(filePath: string, oldName: string, newName: string): RenameResult {
    return renameSymbol(this.files, filePath, oldName, newName);
  }

  getQuickFixes(filePath: string, diagnostics: LanguageDiagnostic[]): QuickFixAction[] {
    return getQuickFixes(this.files, filePath, diagnostics);
  }

  organizeImports(filePath: string): string | null {
    const content = this.files[filePath];
    if (content === undefined) return null;
    return organizeImports(content);
  }
}
