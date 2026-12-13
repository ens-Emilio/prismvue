export type EmbedViewMode = 'editor' | 'preview' | 'split' | 'tests';
export type EmbedTheme = 'light' | 'dark' | 'auto';
export type EmbedAutorun = 'none' | 'tests' | 'preview';

export interface LineHighlightRange {
  start: number;
  end: number;
}

export interface EmbedUrlParams {
  view?: EmbedViewMode;
  file?: string;
  line?: number;
  highlight?: LineHighlightRange[];
  hideFiles?: string[];
  initialTabs?: string[];
  theme?: EmbedTheme;
  readonly?: boolean;
  autorun?: EmbedAutorun;
  tokens?: Record<string, string>;
  showToolbar?: boolean;
  height?: string;
  tutorial?: boolean;
  openInPrismVue?: boolean;
}

export interface StatelessProjectPayload {
  title?: string;
  files: Record<string, string>;
  dependencies?: Record<string, string>;
  activeFile?: string;
  config?: Partial<EmbedUrlParams>;
}

export interface OpenInPrismVueOptions {
  projectId?: string;
  statelessProject?: StatelessProjectPayload;
  baseUrl?: string;
  file?: string;
  line?: number;
  theme?: EmbedTheme;
  fork?: boolean;
}

const VALID_VIEWS = new Set<EmbedViewMode>(['editor', 'preview', 'split', 'tests']);
const VALID_THEMES = new Set<EmbedTheme>(['light', 'dark', 'auto']);
const VALID_AUTORUNS = new Set<EmbedAutorun>(['none', 'tests', 'preview']);

// ---------------------------------------------------------------------------
// F193: Line Highlight Ranges (?highlight=10-18 or ?highlight=5,10-18)
// ---------------------------------------------------------------------------

export function parseHighlightRanges(
  input: string | number[] | LineHighlightRange[] | undefined | null
): LineHighlightRange[] {
  if (!input) return [];

  if (Array.isArray(input)) {
    if (input.length === 0) return [];
    if (typeof input[0] === 'number') {
      const nums = (input as number[])
        .filter((n) => Number.isInteger(n) && n >= 1)
        .sort((a, b) => a - b);
      if (nums.length === 0) return [];
      const merged: LineHighlightRange[] = [];
      let start = nums[0]!;
      let prev = nums[0]!;
      for (let i = 1; i < nums.length; i++) {
        const curr = nums[i]!;
        if (curr === prev) continue;
        if (curr === prev + 1) {
          prev = curr;
        } else {
          merged.push({ start, end: prev });
          start = curr;
          prev = curr;
        }
      }
      merged.push({ start, end: prev });
      return merged;
    }
    return (input as LineHighlightRange[])
      .filter((r) => Number.isInteger(r.start) && Number.isInteger(r.end) && r.start >= 1 && r.end >= 1)
      .map((r) => (r.start <= r.end ? { start: r.start, end: r.end } : { start: r.end, end: r.start }));
  }

  const ranges: LineHighlightRange[] = [];
  const segments = input
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const segment of segments) {
    if (segment.includes('-')) {
      const parts = segment.split('-').map((p) => Number.parseInt(p.trim(), 10));
      const a = parts[0];
      const b = parts[1];
      if (a !== undefined && b !== undefined && Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b >= 1) {
        ranges.push(a <= b ? { start: a, end: b } : { start: b, end: a });
      }
    } else {
      const n = Number.parseInt(segment, 10);
      if (Number.isInteger(n) && n >= 1) {
        ranges.push({ start: n, end: n });
      }
    }
  }

  return ranges;
}

export function serializeHighlightRanges(ranges: LineHighlightRange[]): string {
  return ranges
    .filter((r) => Number.isInteger(r.start) && Number.isInteger(r.end) && r.start >= 1 && r.end >= 1)
    .map((r) => {
      const start = Math.min(r.start, r.end);
      const end = Math.max(r.start, r.end);
      return start === end ? `${start}` : `${start}-${end}`;
    })
    .join(',');
}

export function isLineHighlighted(line: number, ranges: LineHighlightRange[]): boolean {
  return ranges.some((r) => line >= r.start && line <= r.end);
}

// ---------------------------------------------------------------------------
// F194: Selective File Hiding & F197: Initial Tabs
// ---------------------------------------------------------------------------

function matchesFilePattern(filePath: string, pattern: string): boolean {
  const normalizedPath = filePath.replace(/^\/+/, '');
  const normalizedPattern = pattern.trim().replace(/^\/+/, '');
  if (!normalizedPattern) return false;
  if (normalizedPath === normalizedPattern) return true;
  const basename = normalizedPath.split('/').pop() ?? normalizedPath;
  if (!normalizedPattern.includes('/') && basename === normalizedPattern) return true;
  if (normalizedPattern.includes('*')) {
    const escaped = normalizedPattern
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*');
    const regex = new RegExp(`^${escaped}$`);
    return regex.test(normalizedPath) || (!normalizedPattern.includes('/') && regex.test(basename));
  }
  return false;
}

export function filterVisibleFiles(
  files: Record<string, string>,
  hideFiles?: string[]
): Record<string, string> {
  if (!hideFiles || hideFiles.length === 0) {
    return { ...files };
  }
  const visible: Record<string, string> = {};
  for (const [path, content] of Object.entries(files)) {
    const isHidden = hideFiles.some((pattern) => matchesFilePattern(path, pattern));
    if (!isHidden) {
      visible[path] = content;
    }
  }
  return visible;
}

export function resolveInitialTabs(
  files: Record<string, string>,
  initialTabs?: string[],
  primaryFile?: string
): string[] {
  const available = Object.keys(files);
  const availableSet = new Set(available);
  const tabs: string[] = [];

  if (initialTabs && initialTabs.length > 0) {
    for (const tab of initialTabs) {
      const cleaned = tab.trim();
      if (cleaned && availableSet.has(cleaned) && !tabs.includes(cleaned)) {
        tabs.push(cleaned);
      }
    }
  }

  if (primaryFile && availableSet.has(primaryFile) && !tabs.includes(primaryFile)) {
    tabs.unshift(primaryFile);
  }

  if (tabs.length === 0 && available.length > 0) {
    tabs.push(available[0]!);
  }

  return tabs;
}

// ---------------------------------------------------------------------------
// F196: Custom Tokens via Query Params or Host CSS Variables
// ---------------------------------------------------------------------------

export function parseTokensParam(raw: string | null | undefined): Record<string, string> {
  if (!raw || !raw.trim()) return {};
  const trimmed = raw.trim();

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const result: Record<string, string> = {};
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          if (typeof v === 'string' && k.trim()) {
            result[k.trim()] = v.trim();
          }
        }
        return result;
      }
    } catch {
      // Fall through to compact parser
    }
  }

  const tokens: Record<string, string> = {};
  for (const pair of trimmed.split(',')) {
    const sepIdx = pair.indexOf(':');
    if (sepIdx <= 0) continue;
    const key = pair.slice(0, sepIdx).trim();
    const val = pair.slice(sepIdx + 1).trim();
    if (key && val) {
      tokens[key] = val;
    }
  }
  return tokens;
}

export function serializeTokensParam(tokens: Record<string, string>): string {
  return Object.entries(tokens)
    .filter(([k, v]) => k.trim().length > 0 && v.trim().length > 0)
    .map(([k, v]) => `${k.trim()}:${v.trim()}`)
    .join(',');
}

export function applyEmbedTokensToElement(
  element: HTMLElement,
  tokens: Record<string, string>
): void {
  for (const [key, value] of Object.entries(tokens)) {
    const prop = key.startsWith('--') ? key : `--pv-${key}`;
    element.style.setProperty(prop, value);
  }
}

// ---------------------------------------------------------------------------
// F178: Full URL Params Parser & Serializer
// ---------------------------------------------------------------------------

function parseBooleanParam(value: string | null): boolean | undefined {
  if (value === null) return undefined;
  const v = value.trim().toLowerCase();
  if (v === 'true' || v === '1' || v === '') return true;
  if (v === 'false' || v === '0') return false;
  return undefined;
}

function parseListParam(value: string | null): string[] | undefined {
  if (!value) return undefined;
  const items = value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
}

export function parseEmbedUrlParams(input: string | URLSearchParams): EmbedUrlParams {
  let searchParams: URLSearchParams;
  if (input instanceof URLSearchParams) {
    searchParams = input;
  } else {
    const trimmed = input.trim();
    if (trimmed.includes('://')) {
      try {
        searchParams = new URL(trimmed).searchParams;
      } catch {
        searchParams = new URLSearchParams(trimmed.split('?')[1] ?? '');
      }
    } else if (trimmed.includes('?')) {
      searchParams = new URLSearchParams(trimmed.slice(trimmed.indexOf('?') + 1).split('#')[0]);
    } else {
      searchParams = new URLSearchParams(trimmed.split('#')[0]);
    }
  }

  const result: EmbedUrlParams = {};

  const view = searchParams.get('view') as EmbedViewMode | null;
  if (view && VALID_VIEWS.has(view)) {
    result.view = view;
  }

  const file = searchParams.get('file');
  if (file) {
    result.file = file;
  }

  const lineRaw = searchParams.get('line');
  if (lineRaw !== null) {
    const lineNum = Number.parseInt(lineRaw, 10);
    if (Number.isInteger(lineNum) && lineNum >= 1) {
      result.line = lineNum;
    }
  }

  const highlightRaw = searchParams.get('highlight');
  if (highlightRaw) {
    const ranges = parseHighlightRanges(highlightRaw);
    if (ranges.length > 0) {
      result.highlight = ranges;
    }
  }

  const hideFiles = parseListParam(searchParams.get('hideFiles'));
  if (hideFiles) {
    result.hideFiles = hideFiles;
  }

  const initialTabs = parseListParam(searchParams.get('initialTabs'));
  if (initialTabs) {
    result.initialTabs = initialTabs;
  }

  const theme = searchParams.get('theme') as EmbedTheme | null;
  if (theme && VALID_THEMES.has(theme)) {
    result.theme = theme;
  }

  const readonlyVal = parseBooleanParam(searchParams.get('readonly'));
  if (readonlyVal !== undefined) {
    result.readonly = readonlyVal;
  }

  const autorun = searchParams.get('autorun') as EmbedAutorun | null;
  if (autorun && VALID_AUTORUNS.has(autorun)) {
    result.autorun = autorun;
  }

  const tokensRaw = searchParams.get('tokens');
  if (tokensRaw) {
    const tokens = parseTokensParam(tokensRaw);
    if (Object.keys(tokens).length > 0) {
      result.tokens = tokens;
    }
  }

  const showToolbar = parseBooleanParam(searchParams.get('showToolbar'));
  if (showToolbar !== undefined) {
    result.showToolbar = showToolbar;
  }

  const height = searchParams.get('height');
  if (height) {
    result.height = height;
  }

  const tutorial = parseBooleanParam(searchParams.get('tutorial'));
  if (tutorial !== undefined) {
    result.tutorial = tutorial;
  }

  const openInPrismVue = parseBooleanParam(searchParams.get('openInPrismVue'));
  if (openInPrismVue !== undefined) {
    result.openInPrismVue = openInPrismVue;
  }

  return result;
}

export function serializeEmbedUrlParams(params: EmbedUrlParams): URLSearchParams {
  const sp = new URLSearchParams();

  if (params.view && VALID_VIEWS.has(params.view)) {
    sp.set('view', params.view);
  }
  if (params.file) {
    sp.set('file', params.file);
  }
  if (params.line !== undefined && Number.isInteger(params.line) && params.line >= 1) {
    sp.set('line', String(params.line));
  }
  if (params.highlight && params.highlight.length > 0) {
    const serialized = serializeHighlightRanges(params.highlight);
    if (serialized) sp.set('highlight', serialized);
  }
  if (params.hideFiles && params.hideFiles.length > 0) {
    sp.set('hideFiles', params.hideFiles.join(','));
  }
  if (params.initialTabs && params.initialTabs.length > 0) {
    sp.set('initialTabs', params.initialTabs.join(','));
  }
  if (params.theme && VALID_THEMES.has(params.theme)) {
    sp.set('theme', params.theme);
  }
  if (params.readonly !== undefined) {
    sp.set('readonly', String(params.readonly));
  }
  if (params.autorun && VALID_AUTORUNS.has(params.autorun)) {
    sp.set('autorun', params.autorun);
  }
  if (params.tokens && Object.keys(params.tokens).length > 0) {
    const serialized = serializeTokensParam(params.tokens);
    if (serialized) sp.set('tokens', serialized);
  }
  if (params.showToolbar !== undefined) {
    sp.set('showToolbar', String(params.showToolbar));
  }
  if (params.height) {
    sp.set('height', params.height);
  }
  if (params.tutorial !== undefined) {
    sp.set('tutorial', String(params.tutorial));
  }
  if (params.openInPrismVue !== undefined) {
    sp.set('openInPrismVue', String(params.openInPrismVue));
  }

  return sp;
}

export function buildEmbedUrl(
  projectId: string,
  params: EmbedUrlParams = {},
  baseUrl: string = ''
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const sp = serializeEmbedUrlParams(params);
  const qs = sp.toString();
  const path = `${cleanBase}/embed/${encodeURIComponent(projectId)}`;
  return qs ? `${path}?${qs}` : path;
}

// ---------------------------------------------------------------------------
// F191: Stateless URL Sharing (LZ Compression + URL-safe Base64)
// ---------------------------------------------------------------------------

const URL_SAFE_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const REVERSE_ALPHABET: Record<string, number> = {};
for (let i = 0; i < URL_SAFE_ALPHABET.length; i++) {
  REVERSE_ALPHABET[URL_SAFE_ALPHABET.charAt(i)] = i;
}

function lzCompress(
  uncompressed: string,
  bitsPerChar: number,
  getCharFromInt: (index: number) => string
): string {
  if (uncompressed === '') return '';
  let i: number;
  let value: number;
  const contextDictionary: Record<string, number> = Object.create(null);
  const contextDictionaryToCreate: Record<string, boolean> = Object.create(null);
  let contextC = '';
  let contextWC = '';
  let contextW = '';
  let contextEnlargeIn = 2;
  let contextDictSize = 3;
  let contextNumBits = 2;
  const contextData: string[] = [];
  let contextDataVal = 0;
  let contextDataPosition = 0;

  const pushBit = (bit: number) => {
    contextDataVal = (contextDataVal << 1) | bit;
    if (contextDataPosition === bitsPerChar - 1) {
      contextDataPosition = 0;
      contextData.push(getCharFromInt(contextDataVal));
      contextDataVal = 0;
    } else {
      contextDataPosition++;
    }
  };

  for (let ii = 0; ii < uncompressed.length; ii++) {
    contextC = uncompressed.charAt(ii);
    if (contextDictionary[contextC] === undefined) {
      contextDictionary[contextC] = contextDictSize++;
      contextDictionaryToCreate[contextC] = true;
    }

    contextWC = contextW + contextC;
    if (contextDictionary[contextWC] !== undefined) {
      contextW = contextWC;
    } else {
      if (contextDictionaryToCreate[contextW]) {
        if (contextW.charCodeAt(0) < 256) {
          for (i = 0; i < contextNumBits; i++) pushBit(0);
          value = contextW.charCodeAt(0);
          for (i = 0; i < 8; i++) {
            pushBit(value & 1);
            value >>= 1;
          }
        } else {
          value = 1;
          for (i = 0; i < contextNumBits; i++) {
            pushBit(value);
            value = 0;
          }
          value = contextW.charCodeAt(0);
          for (i = 0; i < 16; i++) {
            pushBit(value & 1);
            value >>= 1;
          }
        }
        contextEnlargeIn--;
        if (contextEnlargeIn === 0) {
          contextEnlargeIn = Math.pow(2, contextNumBits);
          contextNumBits++;
        }
        delete contextDictionaryToCreate[contextW];
      } else {
        value = contextDictionary[contextW]!;
        for (i = 0; i < contextNumBits; i++) {
          pushBit(value & 1);
          value >>= 1;
        }
      }
      contextEnlargeIn--;
      if (contextEnlargeIn === 0) {
        contextEnlargeIn = Math.pow(2, contextNumBits);
        contextNumBits++;
      }
      contextDictionary[contextWC] = contextDictSize++;
      contextW = String(contextC);
    }
  }

  if (contextW !== '') {
    if (contextDictionaryToCreate[contextW]) {
      if (contextW.charCodeAt(0) < 256) {
        for (i = 0; i < contextNumBits; i++) pushBit(0);
        value = contextW.charCodeAt(0);
        for (i = 0; i < 8; i++) {
          pushBit(value & 1);
          value >>= 1;
        }
      } else {
        value = 1;
        for (i = 0; i < contextNumBits; i++) {
          pushBit(value);
          value = 0;
        }
        value = contextW.charCodeAt(0);
        for (i = 0; i < 16; i++) {
          pushBit(value & 1);
          value >>= 1;
        }
      }
      contextEnlargeIn--;
      if (contextEnlargeIn === 0) {
        contextEnlargeIn = Math.pow(2, contextNumBits);
        contextNumBits++;
      }
      delete contextDictionaryToCreate[contextW];
    } else {
      value = contextDictionary[contextW]!;
      for (i = 0; i < contextNumBits; i++) {
        pushBit(value & 1);
        value >>= 1;
      }
    }
    contextEnlargeIn--;
    if (contextEnlargeIn === 0) {
      contextEnlargeIn = Math.pow(2, contextNumBits);
      contextNumBits++;
    }
  }

  // Mark end of stream (code 2)
  value = 2;
  for (i = 0; i < contextNumBits; i++) {
    pushBit(value & 1);
    value >>= 1;
  }

  while (true) {
    contextDataVal <<= 1;
    if (contextDataPosition === bitsPerChar - 1) {
      contextData.push(getCharFromInt(contextDataVal));
      break;
    } else {
      contextDataPosition++;
    }
  }

  return contextData.join('');
}

function lzDecompress(
  length: number,
  resetValue: number,
  getNextValue: (index: number) => number
): string | null {
  const dictionary: string[] = ['', '', ''];
  let enlargeIn = 4;
  let dictSize = 4;
  let numBits = 3;
  let entry = '';
  const result: string[] = [];
  let w: string;
  let c: string;

  const data = { val: getNextValue(0), position: resetValue, index: 1 };

  const readBits = (maxPower: number): number => {
    let bits = 0;
    let power = 1;
    while (power !== maxPower) {
      const resb = data.val & data.position;
      data.position >>= 1;
      if (data.position === 0) {
        data.position = resetValue;
        data.val = getNextValue(data.index++);
      }
      bits |= (resb > 0 ? 1 : 0) * power;
      power <<= 1;
    }
    return bits;
  };

  const next = readBits(Math.pow(2, 2));
  switch (next) {
    case 0:
      c = String.fromCharCode(readBits(Math.pow(2, 8)));
      break;
    case 1:
      c = String.fromCharCode(readBits(Math.pow(2, 16)));
      break;
    case 2:
      return '';
    default:
      return null;
  }

  dictionary[3] = c;
  w = c;
  result.push(c);

  while (true) {
    if (data.index > length) return null;

    let code = readBits(Math.pow(2, numBits));

    if (code === 0) {
      dictionary[dictSize++] = String.fromCharCode(readBits(Math.pow(2, 8)));
      code = dictSize - 1;
      enlargeIn--;
    } else if (code === 1) {
      dictionary[dictSize++] = String.fromCharCode(readBits(Math.pow(2, 16)));
      code = dictSize - 1;
      enlargeIn--;
    } else if (code === 2) {
      return result.join('');
    }

    if (enlargeIn === 0) {
      enlargeIn = Math.pow(2, numBits);
      numBits++;
    }

    if (dictionary[code] !== undefined) {
      entry = dictionary[code]!;
    } else if (code === dictSize) {
      entry = w + w.charAt(0);
    } else {
      return null;
    }

    result.push(entry);
    dictionary[dictSize++] = w + entry.charAt(0);
    enlargeIn--;
    w = entry;

    if (enlargeIn === 0) {
      enlargeIn = Math.pow(2, numBits);
      numBits++;
    }
  }
}

export function compressToUrlSafe(input: string): string {
  if (!input) return '';
  return lzCompress(input, 6, (a) => URL_SAFE_ALPHABET.charAt(a));
}

export function decompressFromUrlSafe(encoded: string): string | null {
  if (!encoded) return '';
  const cleaned = encoded.trim();
  for (let i = 0; i < cleaned.length; i++) {
    if (REVERSE_ALPHABET[cleaned.charAt(i)] === undefined) {
      return null;
    }
  }
  return lzDecompress(cleaned.length, 32, (index) => REVERSE_ALPHABET[cleaned.charAt(index)] ?? 0);
}

export function encodeStatelessProject(project: StatelessProjectPayload): string {
  const json = JSON.stringify(project);
  return compressToUrlSafe(json);
}

export function decodeStatelessProject(encoded: string): StatelessProjectPayload {
  const json = decompressFromUrlSafe(encoded);
  if (!json) {
    throw new Error('Failed to decompress stateless project payload');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('Invalid JSON in stateless project payload');
  }
  if (!parsed || typeof parsed !== 'object' || !('files' in parsed)) {
    throw new Error('Stateless project payload must contain a files record');
  }
  const record = parsed as StatelessProjectPayload;
  if (!record.files || typeof record.files !== 'object' || Array.isArray(record.files)) {
    throw new Error('Stateless project files must be a key-value map');
  }
  return record;
}

export function buildStatelessEmbedUrl(
  project: StatelessProjectPayload,
  baseUrl: string = '',
  params: EmbedUrlParams = {}
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const sp = serializeEmbedUrlParams(params);
  const qs = sp.toString();
  const encoded = encodeStatelessProject(project);
  const path = `${cleanBase}/embed/stateless${qs ? `?${qs}` : ''}`;
  return `${path}#code=${encoded}`;
}

export function extractStatelessProjectFromUrl(url: string): StatelessProjectPayload | null {
  const hashIdx = url.indexOf('#');
  if (hashIdx === -1) return null;
  const hash = url.slice(hashIdx + 1);
  const hashParams = new URLSearchParams(hash);
  const code = hashParams.get('code');
  if (!code) return null;
  try {
    return decodeStatelessProject(code);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// F192: "Open in PrismVue" URL Generator
// ---------------------------------------------------------------------------

export function buildOpenInPrismVueUrl(options: OpenInPrismVueOptions): string {
  const base = (options.baseUrl ?? 'https://prismvue.dev').replace(/\/+$/, '');
  const sp = new URLSearchParams();

  if (options.file) sp.set('file', options.file);
  if (options.line !== undefined && Number.isInteger(options.line) && options.line >= 1) {
    sp.set('line', String(options.line));
  }
  if (options.theme && VALID_THEMES.has(options.theme)) {
    sp.set('theme', options.theme);
  }
  if (options.fork) {
    sp.set('fork', 'true');
  }

  const qs = sp.toString();

  if (options.statelessProject) {
    const encoded = encodeStatelessProject(options.statelessProject);
    return `${base}/new${qs ? `?${qs}` : ''}#code=${encoded}`;
  }

  if (!options.projectId) {
    throw new Error('Either projectId or statelessProject is required to build an Open in PrismVue URL');
  }

  return `${base}/p/${encodeURIComponent(options.projectId)}${qs ? `?${qs}` : ''}`;
}
