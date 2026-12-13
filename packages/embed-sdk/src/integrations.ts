import {
  mountEmbed,
  type AutoResizeOptions,
  type ClickToLoadOptions,
  type EmbedSDK,
  type LazyLoadOptions,
  type MountEmbedOptions,
} from './mounting.js';
import {
  buildEmbedUrl,
  buildStatelessEmbedUrl,
  decodeStatelessProject,
  encodeStatelessProject,
  parseHighlightRanges,
  parseTokensParam,
  serializeEmbedUrlParams,
  serializeHighlightRanges,
  type EmbedAutorun,
  type EmbedTheme,
  type EmbedUrlParams,
  type EmbedViewMode,
  type StatelessProjectPayload,
} from './urlParams.js';

// ---------------------------------------------------------------------------
// F187: Vue 3 <PrismVueEmbed> Component (Zero-SFC, VitePress & Vue 3 ready)
// ---------------------------------------------------------------------------

export interface PrismVueEmbedProps {
  projectId: string;
  view?: EmbedViewMode;
  file?: string;
  line?: number;
  highlight?: string | number[];
  hideFiles?: string[];
  initialTabs?: string[];
  theme?: EmbedTheme;
  readonly?: boolean;
  autorun?: EmbedAutorun;
  height?: string;
  lazy?: boolean | LazyLoadOptions;
  clickToLoad?: boolean | ClickToLoadOptions;
  autoResize?: boolean | AutoResizeOptions;
  baseUrl?: string;
  allowedOrigins?: string[];
  tokens?: Record<string, string>;
  statelessProject?: StatelessProjectPayload;
  code?: string;
}

export interface VueLikeRuntime {
  defineComponent: (options: any) => any;
  h: (type: any, props?: Record<string, any> | null, children?: any) => any;
  ref: <T>(value: T) => { value: T };
  onMounted: (fn: () => void) => void;
  onBeforeUnmount: (fn: () => void) => void;
  watch?: (source: () => any, cb: (val: any) => void) => void;
}

export function buildMountOptionsFromProps(
  props: Partial<PrismVueEmbedProps>,
  emit?: (event: string, ...args: any[]) => void
): MountEmbedOptions {
  let statelessProject = props.statelessProject;
  if (!statelessProject && props.code) {
    try {
      statelessProject = decodeStatelessProject(props.code);
    } catch {
      // Ignore malformed code attribute
    }
  }

  return {
    view: props.view,
    file: props.file,
    line: props.line,
    highlight: props.highlight,
    hideFiles: props.hideFiles,
    initialTabs: props.initialTabs,
    theme: props.theme,
    readonly: props.readonly,
    autorun: props.autorun,
    height: props.height ?? '600px',
    lazy: props.lazy,
    clickToLoad: props.clickToLoad,
    autoResize: props.autoResize,
    baseUrl: props.baseUrl,
    allowedOrigins: props.allowedOrigins,
    tokens: props.tokens,
    statelessProject,
    onReady: emit ? (project) => emit('ready', project) : undefined,
    onChange: emit ? (filePath, content) => emit('change', { filePath, content }) : undefined,
    onTestComplete: emit ? (result) => emit('test-complete', result) : undefined,
    onBuildComplete: emit ? (result) => emit('build-complete', result) : undefined,
    onError: emit ? (error) => emit('error', error) : undefined,
    onResize: emit ? (dims) => emit('resize', dims) : undefined,
  };
}

export const PRISMVUE_EMBED_PROP_DEFS = {
  projectId: { type: String, default: 'stateless' },
  view: { type: String, default: 'split' },
  file: { type: String, default: undefined },
  line: { type: Number, default: undefined },
  highlight: { type: [String, Array], default: undefined },
  hideFiles: { type: Array, default: undefined },
  initialTabs: { type: Array, default: undefined },
  theme: { type: String, default: 'auto' },
  readonly: { type: Boolean, default: false },
  autorun: { type: String, default: 'none' },
  height: { type: String, default: '600px' },
  lazy: { type: [Boolean, Object], default: false },
  clickToLoad: { type: [Boolean, Object], default: false },
  autoResize: { type: [Boolean, Object], default: false },
  baseUrl: { type: String, default: '' },
  allowedOrigins: { type: Array, default: undefined },
  tokens: { type: Object, default: undefined },
  statelessProject: { type: Object, default: undefined },
  code: { type: String, default: undefined },
} as const;

export const PRISMVUE_EMBED_EMITS = [
  'ready',
  'change',
  'test-complete',
  'build-complete',
  'error',
  'resize',
] as const;

/**
 * Factory for creating a full Vue 3 component using the host application's `vue` runtime
 * (`defineComponent`, `h`, `ref`, `onMounted`, `onBeforeUnmount`, `watch`).
 */
export function createPrismVueEmbedComponent(vue: VueLikeRuntime): any {
  return vue.defineComponent({
    name: 'PrismVueEmbed',
    props: PRISMVUE_EMBED_PROP_DEFS,
    emits: [...PRISMVUE_EMBED_EMITS],
    setup(props: PrismVueEmbedProps, ctx: { emit: (event: string, ...args: any[]) => void; expose?: (exposed: any) => void }) {
      const containerRef = vue.ref<HTMLElement | null>(null);
      let sdkInstance: EmbedSDK | null = null;
      let disposed = false;

      vue.onMounted(() => {
        if (!containerRef.value) return;
        const mountOpts = buildMountOptionsFromProps(props, ctx.emit);
        mountEmbed(props.projectId || 'stateless', containerRef.value, mountOpts)
          .then((sdk) => {
            if (disposed) {
              sdk.destroy();
              return;
            }
            sdkInstance = sdk;
          })
          .catch((err) => {
            ctx.emit('error', err instanceof Error ? err.message : String(err));
          });
      });

      if (vue.watch) {
        vue.watch(
          () => props.theme,
          (newTheme) => {
            if (sdkInstance && newTheme) {
              sdkInstance.setTheme(newTheme).catch(() => {});
            }
          }
        );
      }

      vue.onBeforeUnmount(() => {
        disposed = true;
        sdkInstance?.destroy();
        sdkInstance = null;
      });

      ctx.expose?.({
        getSDK: () => sdkInstance,
      });

      return () =>
        vue.h('div', {
          ref: containerRef,
          class: 'prismvue-embed-host',
          style: { width: '100%', minHeight: props.height ?? '600px' },
          'data-project-id': props.projectId,
        });
    },
  });
}

/**
 * Ready-to-register Vue 3 / VitePress Options-API compatible component definition
 * that requires no `.vue` SFC compiler or bundled Vue dependency.
 */
export const PrismVueEmbedComponent = {
  name: 'PrismVueEmbed',
  props: PRISMVUE_EMBED_PROP_DEFS,
  emits: [...PRISMVUE_EMBED_EMITS],
  data() {
    return {
      _sdk: null as EmbedSDK | null,
      _disposed: false,
    };
  },
  mounted(this: any) {
    const el: HTMLElement | undefined = this.$refs?.container ?? this.$el;
    if (!el) return;
    const emit = typeof this.$emit === 'function' ? this.$emit.bind(this) : undefined;
    const mountOpts = buildMountOptionsFromProps(this.$props ?? this, emit);
    mountEmbed(this.projectId || 'stateless', el, mountOpts)
      .then((sdk) => {
        if (this._disposed) {
          sdk.destroy();
          return;
        }
        this._sdk = sdk;
      })
      .catch((err) => {
        emit?.('error', err instanceof Error ? err.message : String(err));
      });
  },
  watch: {
    theme(this: any, nextTheme: EmbedTheme) {
      if (this._sdk && nextTheme) {
        this._sdk.setTheme(nextTheme).catch(() => {});
      }
    },
  },
  beforeUnmount(this: any) {
    this._disposed = true;
    this._sdk?.destroy();
    this._sdk = null;
  },
  template:
    '<div ref="container" class="prismvue-embed-host" :style="{ width: \'100%\', minHeight: height }" :data-project-id="projectId"></div>',
};

// ---------------------------------------------------------------------------
// F188: VitePress Markdown Plugin (```vue prismvue ...)
// ---------------------------------------------------------------------------

export interface MarkdownItTokenLike {
  info: string;
  content: string;
  attrGet?: (name: string) => string | null;
}

export type MarkdownItFenceRule = (
  tokens: MarkdownItTokenLike[],
  idx: number,
  options: any,
  env: any,
  self: any
) => string;

export interface MarkdownItLike {
  renderer: {
    rules: {
      fence?: MarkdownItFenceRule;
      [key: string]: any;
    };
  };
}

export interface VitePressPrismVuePluginOptions {
  baseUrl?: string;
  defaultHeight?: string;
  defaultTheme?: EmbedTheme;
  defaultView?: EmbedViewMode;
  componentName?: string;
  renderMode?: 'vue-component' | 'web-component' | 'iframe';
}

export interface ParsedFenceInfo {
  isPrismVue: boolean;
  lang: string;
  options: Record<string, string | boolean>;
}

export function parsePrismVueFenceInfo(info: string): ParsedFenceInfo {
  const trimmed = info.trim();
  if (!trimmed) {
    return { isPrismVue: false, lang: '', options: {} };
  }

  const tokens = trimmed.match(/(?:[^\s"]+|"[^"]*")+/g) ?? [];
  const lang = tokens[0] ?? '';
  let isPrismVue = false;
  const options: Record<string, string | boolean> = {};

  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (token === 'prismvue') {
      isPrismVue = true;
      continue;
    }
    const eqIdx = token.indexOf('=');
    if (eqIdx > 0) {
      const key = token.slice(0, eqIdx).trim();
      const rawVal = token.slice(eqIdx + 1).trim().replace(/^"|"$/g, '');
      if (rawVal === 'true') options[key] = true;
      else if (rawVal === 'false') options[key] = false;
      else options[key] = rawVal;
    } else if (token) {
      options[token] = true;
    }
  }

  return { isPrismVue, lang, options };
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function vitepressPrismVuePlugin(
  md: MarkdownItLike,
  pluginOptions: VitePressPrismVuePluginOptions = {}
): void {
  const defaultFence = md.renderer.rules.fence;
  const componentName = pluginOptions.componentName ?? 'PrismVueEmbed';
  const renderMode = pluginOptions.renderMode ?? 'vue-component';

  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    if (!token) {
      return defaultFence ? defaultFence(tokens, idx, options, env, self) : '';
    }

    const parsed = parsePrismVueFenceInfo(token.info ?? '');
    if (!parsed.isPrismVue) {
      return defaultFence ? defaultFence(tokens, idx, options, env, self) : `<pre><code>${escapeHtmlAttr(token.content)}</code></pre>`;
    }

    const fileName =
      typeof parsed.options['file'] === 'string'
        ? parsed.options['file']
        : parsed.lang === 'ts' || parsed.lang === 'typescript'
          ? 'src/main.ts'
          : 'src/App.vue';

    const view = (parsed.options['view'] as EmbedViewMode | undefined) ?? pluginOptions.defaultView ?? 'split';
    const theme = (parsed.options['theme'] as EmbedTheme | undefined) ?? pluginOptions.defaultTheme ?? 'auto';
    const height = (parsed.options['height'] as string | undefined) ?? pluginOptions.defaultHeight ?? '480px';
    const readonly = parsed.options['readonly'] === true;
    const lazy = parsed.options['lazy'] === true;
    const clickToLoad = parsed.options['clickToLoad'] === true || parsed.options['click-to-load'] === true;
    const highlight = typeof parsed.options['highlight'] === 'string' ? parsed.options['highlight'] : undefined;
    const autorun = parsed.options['autorun'] as EmbedAutorun | undefined;

    const payload: StatelessProjectPayload = {
      files: { [fileName]: token.content },
      activeFile: fileName,
    };
    const encoded = encodeStatelessProject(payload);

    if (renderMode === 'iframe') {
      const urlParams: EmbedUrlParams = {
        view,
        theme,
        file: fileName,
        readonly: readonly || undefined,
        autorun,
        highlight: highlight ? parseHighlightRanges(highlight) : undefined,
      };
      const src = buildStatelessEmbedUrl(payload, pluginOptions.baseUrl ?? 'https://prismvue.dev', urlParams);
      return `<iframe src="${escapeHtmlAttr(src)}" style="width:100%;height:${escapeHtmlAttr(height)};border:none;border-radius:8px;" loading="${lazy ? 'lazy' : 'eager'}" allow="clipboard-read; clipboard-write"></iframe>`;
    }

    if (renderMode === 'web-component') {
      const attrs: string[] = [
        `code="${escapeHtmlAttr(encoded)}"`,
        `view="${escapeHtmlAttr(view)}"`,
        `theme="${escapeHtmlAttr(theme)}"`,
        `height="${escapeHtmlAttr(height)}"`,
        `file="${escapeHtmlAttr(fileName)}"`,
      ];
      if (pluginOptions.baseUrl) attrs.push(`base-url="${escapeHtmlAttr(pluginOptions.baseUrl)}"`);
      if (readonly) attrs.push('readonly');
      if (lazy) attrs.push('lazy');
      if (clickToLoad) attrs.push('click-to-load');
      if (highlight) attrs.push(`highlight="${escapeHtmlAttr(highlight)}"`);
      if (autorun) attrs.push(`autorun="${escapeHtmlAttr(autorun)}"`);
      return `<prismvue-embed ${attrs.join(' ')}></prismvue-embed>`;
    }

    // Default: Vue 3 component markup for VitePress
    const vueAttrs: string[] = [
      `code="${escapeHtmlAttr(encoded)}"`,
      `view="${escapeHtmlAttr(view)}"`,
      `theme="${escapeHtmlAttr(theme)}"`,
      `height="${escapeHtmlAttr(height)}"`,
      `file="${escapeHtmlAttr(fileName)}"`,
    ];
    if (pluginOptions.baseUrl) vueAttrs.push(`base-url="${escapeHtmlAttr(pluginOptions.baseUrl)}"`);
    if (readonly) vueAttrs.push(':readonly="true"');
    if (lazy) vueAttrs.push(':lazy="true"');
    if (clickToLoad) vueAttrs.push(':click-to-load="true"');
    if (highlight) vueAttrs.push(`highlight="${escapeHtmlAttr(highlight)}"`);
    if (autorun) vueAttrs.push(`autorun="${escapeHtmlAttr(autorun)}"`);

    return `<${componentName} ${vueAttrs.join(' ')} />`;
  };
}

// ---------------------------------------------------------------------------
// F189: Native Framework-Agnostic Web Component <prismvue-embed>
// ---------------------------------------------------------------------------

export const PRISMVUE_OBSERVED_ATTRIBUTES = [
  'project-id',
  'view',
  'file',
  'line',
  'highlight',
  'hide-files',
  'initial-tabs',
  'theme',
  'readonly',
  'autorun',
  'height',
  'lazy',
  'click-to-load',
  'auto-resize',
  'base-url',
  'allowed-origins',
  'tokens',
  'code',
] as const;

const BaseHTMLElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined'
    ? HTMLElement
    : (class {} as unknown as typeof HTMLElement);

export class PrismVueEmbedElement extends BaseHTMLElement {
  static get observedAttributes(): readonly string[] {
    return PRISMVUE_OBSERVED_ATTRIBUTES;
  }

  private _sdk: EmbedSDK | null = null;
  private _mountContainer: HTMLElement | null = null;
  private _mounted = false;

  get sdk(): EmbedSDK | null {
    return this._sdk;
  }

  getEmbedOptions(): MountEmbedOptions {
    const getAttr = (name: string): string | null =>
      typeof this.getAttribute === 'function' ? this.getAttribute(name) : null;
    const hasAttr = (name: string): boolean =>
      typeof this.hasAttribute === 'function' ? this.hasAttribute(name) : false;

    const lineRaw = getAttr('line');
    const line = lineRaw ? Number.parseInt(lineRaw, 10) : undefined;
    const hideFilesRaw = getAttr('hide-files');
    const initialTabsRaw = getAttr('initial-tabs');
    const allowedOriginsRaw = getAttr('allowed-origins');
    const tokensRaw = getAttr('tokens');
    const codeRaw = getAttr('code');

    let statelessProject: StatelessProjectPayload | undefined;
    if (codeRaw) {
      try {
        statelessProject = decodeStatelessProject(codeRaw);
      } catch {
        // Ignore invalid code attribute
      }
    }

    return {
      view: (getAttr('view') as EmbedViewMode | null) ?? undefined,
      file: getAttr('file') ?? undefined,
      line: Number.isInteger(line) ? line : undefined,
      highlight: getAttr('highlight') ?? undefined,
      hideFiles: hideFilesRaw
        ? hideFilesRaw.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined,
      initialTabs: initialTabsRaw
        ? initialTabsRaw.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined,
      theme: (getAttr('theme') as EmbedTheme | null) ?? undefined,
      readonly: hasAttr('readonly') && getAttr('readonly') !== 'false',
      autorun: (getAttr('autorun') as EmbedAutorun | null) ?? undefined,
      height: getAttr('height') ?? '600px',
      lazy: hasAttr('lazy') && getAttr('lazy') !== 'false',
      clickToLoad: hasAttr('click-to-load') && getAttr('click-to-load') !== 'false',
      autoResize: hasAttr('auto-resize') && getAttr('auto-resize') !== 'false',
      baseUrl: getAttr('base-url') ?? undefined,
      allowedOrigins: allowedOriginsRaw
        ? allowedOriginsRaw.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined,
      tokens: tokensRaw ? parseTokensParam(tokensRaw) : undefined,
      statelessProject,
    };
  }

  connectedCallback(): void {
    if (this._mounted || typeof document === 'undefined') return;
    this._mounted = true;

    const root =
      typeof this.attachShadow === 'function'
        ? (this.shadowRoot ?? this.attachShadow({ mode: 'open' }))
        : this;

    const style = document.createElement('style');
    style.textContent = ':host { display: block; width: 100%; } .pv-wc-root { width: 100%; }';
    const container = document.createElement('div');
    container.className = 'pv-wc-root';

    root.appendChild(style);
    root.appendChild(container);
    this._mountContainer = container;

    const projectId =
      (typeof this.getAttribute === 'function' ? this.getAttribute('project-id') : null) || 'stateless';

    const dispatch = (eventName: string, detail: unknown) => {
      if (typeof CustomEvent !== 'undefined' && typeof this.dispatchEvent === 'function') {
        this.dispatchEvent(new CustomEvent(eventName, { detail, bubbles: true, composed: true }));
      }
    };

    const options = this.getEmbedOptions();
    mountEmbed(projectId, container, {
      ...options,
      onReady: (project) => dispatch('prismvue:ready', { project }),
      onChange: (filePath, content) => dispatch('prismvue:change', { filePath, content }),
      onTestComplete: (result) => dispatch('prismvue:test-complete', { result }),
      onBuildComplete: (result) => dispatch('prismvue:build-complete', { result }),
      onError: (error) => dispatch('prismvue:error', { error }),
      onResize: (dimensions) => dispatch('prismvue:resize', dimensions),
    })
      .then((sdk) => {
        if (!this._mounted) {
          sdk.destroy();
          return;
        }
        this._sdk = sdk;
      })
      .catch((err) => {
        dispatch('prismvue:error', { error: err instanceof Error ? err.message : String(err) });
      });
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue || !this._sdk) return;
    if (name === 'theme' && (newValue === 'light' || newValue === 'dark' || newValue === 'auto')) {
      this._sdk.setTheme(newValue).catch(() => {});
    }
    if (name === 'tokens' && newValue) {
      this._sdk.setTokens(parseTokensParam(newValue)).catch(() => {});
    }
  }

  disconnectedCallback(): void {
    this._mounted = false;
    this._sdk?.destroy();
    this._sdk = null;
    if (this._mountContainer) {
      this._mountContainer.innerHTML = '';
      this._mountContainer = null;
    }
  }
}

export function registerPrismVueWebComponent(tagName: string = 'prismvue-embed'): boolean {
  if (typeof customElements === 'undefined') {
    return false;
  }
  if (!customElements.get(tagName)) {
    customElements.define(tagName, PrismVueEmbedElement);
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// F190: Embed Code Snippet Generator (iframe, Vue, Web Component, JS SDK)
// ---------------------------------------------------------------------------

export type EmbedSnippetFormat = 'iframe' | 'vue' | 'web-component' | 'sdk';

export interface GenerateEmbedCodeOptions {
  projectId?: string;
  statelessProject?: StatelessProjectPayload;
  format: EmbedSnippetFormat;
  baseUrl?: string;
  params?: EmbedUrlParams;
  height?: string;
  lazy?: boolean;
  clickToLoad?: boolean;
  autoResize?: boolean;
  title?: string;
}

export function generateEmbedCode(options: GenerateEmbedCodeOptions): string {
  const baseUrl = (options.baseUrl ?? 'https://prismvue.dev').replace(/\/+$/, '');
  const projectId = options.projectId ?? 'demo-project';
  const params: EmbedUrlParams = { ...(options.params ?? {}) };
  const height = options.height ?? params.height ?? '600px';
  const title = options.title ?? `PrismVue — ${projectId}`;

  const embedUrl = options.statelessProject
    ? buildStatelessEmbedUrl(options.statelessProject, baseUrl, params)
    : buildEmbedUrl(projectId, params, baseUrl);

  switch (options.format) {
    case 'iframe': {
      const loadingAttr = options.lazy ? ' loading="lazy"' : '';
      return [
        `<iframe`,
        `  src="${escapeHtmlAttr(embedUrl)}"`,
        `  title="${escapeHtmlAttr(title)}"`,
        `  style="width: 100%; height: ${escapeHtmlAttr(height)}; border: 0; border-radius: 8px; overflow: hidden;"`,
        `  allow="clipboard-read; clipboard-write"`,
        `  sandbox="allow-scripts allow-same-origin allow-forms allow-modals"${loadingAttr}`,
        `></iframe>`,
      ].join('\n');
    }

    case 'vue': {
      const attrs: string[] = [];
      if (options.statelessProject) {
        attrs.push(`code="${encodeStatelessProject(options.statelessProject)}"`);
      } else {
        attrs.push(`project-id="${projectId}"`);
      }
      if (params.view) attrs.push(`view="${params.view}"`);
      if (params.theme) attrs.push(`theme="${params.theme}"`);
      if (params.file) attrs.push(`file="${params.file}"`);
      if (params.line !== undefined) attrs.push(`:line="${params.line}"`);
      if (params.highlight && params.highlight.length > 0) {
        attrs.push(`highlight="${serializeHighlightRanges(params.highlight)}"`);
      }
      if (params.hideFiles && params.hideFiles.length > 0) {
        attrs.push(`:hide-files='${JSON.stringify(params.hideFiles)}'`);
      }
      if (params.initialTabs && params.initialTabs.length > 0) {
        attrs.push(`:initial-tabs='${JSON.stringify(params.initialTabs)}'`);
      }
      if (params.readonly) attrs.push(':readonly="true"');
      if (params.autorun) attrs.push(`autorun="${params.autorun}"`);
      attrs.push(`height="${height}"`);
      if (options.lazy) attrs.push(':lazy="true"');
      if (options.clickToLoad) attrs.push(':click-to-load="true"');
      if (options.autoResize) attrs.push(':auto-resize="true"');
      if (options.baseUrl) attrs.push(`base-url="${baseUrl}"`);

      return `<PrismVueEmbed\n  ${attrs.join('\n  ')}\n/>`;
    }

    case 'web-component': {
      const attrs: string[] = [];
      if (options.statelessProject) {
        attrs.push(`code="${encodeStatelessProject(options.statelessProject)}"`);
      } else {
        attrs.push(`project-id="${projectId}"`);
      }
      const sp = serializeEmbedUrlParams(params);
      sp.forEach((val, key) => {
        const kebab = key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
        attrs.push(`${kebab}="${escapeHtmlAttr(val)}"`);
      });
      if (!sp.has('height')) attrs.push(`height="${escapeHtmlAttr(height)}"`);
      if (options.lazy) attrs.push('lazy');
      if (options.clickToLoad) attrs.push('click-to-load');
      if (options.autoResize) attrs.push('auto-resize');
      if (options.baseUrl) attrs.push(`base-url="${escapeHtmlAttr(baseUrl)}"`);

      return [
        `<script type="module">`,
        `  import { registerPrismVueWebComponent } from '@prismvue/embed-sdk';`,
        `  registerPrismVueWebComponent();`,
        `</script>`,
        `<prismvue-embed`,
        `  ${attrs.join('\n  ')}`,
        `></prismvue-embed>`,
      ].join('\n');
    }

    case 'sdk': {
      const configObj: Record<string, unknown> = {
        ...params,
        height,
      };
      if (params.highlight && params.highlight.length > 0) {
        configObj['highlight'] = serializeHighlightRanges(params.highlight);
      }
      if (options.baseUrl) configObj['baseUrl'] = baseUrl;
      if (options.lazy) configObj['lazy'] = true;
      if (options.clickToLoad) configObj['clickToLoad'] = true;
      if (options.autoResize) configObj['autoResize'] = true;
      if (options.statelessProject) configObj['statelessProject'] = options.statelessProject;

      return [
        `import { mountEmbed } from '@prismvue/embed-sdk';`,
        ``,
        `const sdk = await mountEmbed(${JSON.stringify(projectId)}, document.getElementById('prismvue-root')!, ${JSON.stringify(configObj, null, 2)});`,
      ].join('\n');
    }
  }
}

export function generateAllEmbedSnippets(
  options: Omit<GenerateEmbedCodeOptions, 'format'>
): Record<EmbedSnippetFormat, string> {
  return {
    iframe: generateEmbedCode({ ...options, format: 'iframe' }),
    vue: generateEmbedCode({ ...options, format: 'vue' }),
    'web-component': generateEmbedCode({ ...options, format: 'web-component' }),
    sdk: generateEmbedCode({ ...options, format: 'sdk' }),
  };
}
