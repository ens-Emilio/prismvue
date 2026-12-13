export const EMBED_PROTOCOL_VERSION = '2.0.0' as const;

// ---------------------------------------------------------------------------
// F182: Standardized postMessage Protocol
// ---------------------------------------------------------------------------

export const EMBED_EVENTS = {
  onReady: 'embed:ready',
  onChange: 'embed:code-change',
  onCodeChange: 'embed:code-change',
  onFileCreate: 'embed:file-create',
  onFileDelete: 'embed:file-delete',
  onFileRename: 'embed:file-rename',
  onTestComplete: 'embed:test-complete',
  onBuildComplete: 'embed:build-complete',
  onError: 'embed:error',
  onConsoleLog: 'embed:console',
  onResize: 'embed:resize',
  onTutorialStepChange: 'embed:tutorial-step-change',
  onResponse: 'embed:response',
} as const;

export type EmbedEventKey = keyof typeof EMBED_EVENTS;
export type EmbedEventWireType = (typeof EMBED_EVENTS)[EmbedEventKey];

export const EMBED_COMMANDS = {
  getProject: 'embed:get-project',
  getFile: 'embed:get-file',
  setFile: 'embed:set-file',
  getFiles: 'embed:get-files',
  setFiles: 'embed:set-files',
  createFile: 'embed:create-file',
  deleteFile: 'embed:delete-file',
  renameFile: 'embed:rename-file',
  runTests: 'embed:run-tests',
  build: 'embed:build',
  getConfig: 'embed:get-config',
  setConfig: 'embed:set-config',
  focus: 'embed:focus',
  setTheme: 'embed:set-theme',
  setTokens: 'embed:set-tokens',
  reset: 'embed:reset',
  showSolution: 'embed:show-solution',
} as const;

export type EmbedCommandKey = keyof typeof EMBED_COMMANDS;
export type EmbedCommandWireType = (typeof EMBED_COMMANDS)[EmbedCommandKey];

export interface EmbedMessageEnvelope<T = unknown> {
  type: string;
  protocolVersion: string;
  payload?: T;
  requestId?: number;
  timestamp: number;
}

export function createEmbedEnvelope<T = unknown>(
  type: string,
  payload?: T,
  requestId?: number
): EmbedMessageEnvelope<T> {
  const envelope: EmbedMessageEnvelope<T> = {
    type,
    protocolVersion: EMBED_PROTOCOL_VERSION,
    timestamp: Date.now(),
  };
  if (payload !== undefined) {
    envelope.payload = payload;
  }
  if (requestId !== undefined) {
    envelope.requestId = requestId;
  }
  return envelope;
}

export function isValidEmbedMessage(data: unknown): data is { type: string; [key: string]: unknown } {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return false;
  }
  const candidate = data as Record<string, unknown>;
  return typeof candidate['type'] === 'string' && candidate['type'].startsWith('embed:');
}

// ---------------------------------------------------------------------------
// F183: Strict allowedOrigins Validator (Exact + Subdomain Wildcard)
// ---------------------------------------------------------------------------

export interface OriginValidationResult {
  allowed: boolean;
  reason?: string;
  matchedRule?: string;
}

const ALLOWED_SCHEMES = new Set(['http:', 'https:']);

function parseNormalizedOrigin(raw: string): { protocol: string; hostname: string; port: string; normalized: string } | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'null') return null;

  try {
    const parsed = new URL(trimmed);
    if (!ALLOWED_SCHEMES.has(parsed.protocol)) {
      return null;
    }
    if (!parsed.hostname) {
      return null;
    }
    // Reject URLs that include path, query, or hash when validating a pure origin
    if (parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '') {
      // Only allow trailing slash if trimmed ended with /; otherwise reject non-origin strings
      if (trimmed.replace(/\/$/, '') !== parsed.origin) {
        return null;
      }
    }
    const defaultPort = parsed.protocol === 'https:' ? '443' : '80';
    const port = parsed.port || defaultPort;
    return {
      protocol: parsed.protocol,
      hostname: parsed.hostname.toLowerCase(),
      port,
      normalized: parsed.origin.toLowerCase(),
    };
  } catch {
    return null;
  }
}

function matchWildcardOriginRule(
  origin: { protocol: string; hostname: string; port: string },
  rule: string
): boolean {
  // Expected pattern: https://*.example.com or https://*.example.com:8443
  const wildcardMatch = /^(https?):\/\/\*\.([a-z0-9.-]+)(?::(\d+))?$/i.exec(rule.trim());
  if (!wildcardMatch) return false;

  const ruleProtocol = `${wildcardMatch[1]!.toLowerCase()}:`;
  const baseDomain = wildcardMatch[2]!.toLowerCase();
  const rulePort = wildcardMatch[3] || (ruleProtocol === 'https:' ? '443' : '80');

  // Guard against overly broad wildcard like https://*.com (must have at least one dot in baseDomain)
  if (!baseDomain.includes('.')) return false;

  if (origin.protocol !== ruleProtocol) return false;
  if (origin.port !== rulePort) return false;

  // Must be a strict subdomain: suffix ".baseDomain" with non-empty subdomain prefix
  const suffix = `.${baseDomain}`;
  if (!origin.hostname.endsWith(suffix)) return false;

  const subdomainPrefix = origin.hostname.slice(0, -suffix.length);
  if (!subdomainPrefix || subdomainPrefix.startsWith('.') || subdomainPrefix.endsWith('.')) {
    return false;
  }

  return true;
}

export function validateOrigin(origin: string, allowedOrigins: string[]): OriginValidationResult {
  if (!allowedOrigins || allowedOrigins.length === 0) {
    return { allowed: false, reason: 'No allowedOrigins configured (fail-closed)' };
  }

  if (!origin || origin === 'null') {
    return { allowed: false, reason: 'Origin is empty or opaque ("null")' };
  }

  const parsedOrigin = parseNormalizedOrigin(origin);
  if (!parsedOrigin) {
    return { allowed: false, reason: `Invalid or unsupported origin: ${origin}` };
  }

  for (const rawRule of allowedOrigins) {
    const rule = rawRule.trim();
    if (!rule) continue;

    if (rule === '*') {
      return { allowed: true, matchedRule: '*' };
    }

    if (rule.includes('*.')) {
      if (matchWildcardOriginRule(parsedOrigin, rule)) {
        return { allowed: true, matchedRule: rule };
      }
      continue;
    }

    const parsedRule = parseNormalizedOrigin(rule);
    if (parsedRule && parsedRule.normalized === parsedOrigin.normalized) {
      return { allowed: true, matchedRule: rule };
    }
  }

  return {
    allowed: false,
    reason: `Origin "${origin}" is not permitted by allowedOrigins`,
  };
}

export function isOriginAllowed(origin: string, allowedOrigins: string[]): boolean {
  return validateOrigin(origin, allowedOrigins).allowed;
}

export class OriginGuard {
  private readonly allowedOrigins: string[];

  constructor(allowedOrigins: string[]) {
    this.allowedOrigins = [...allowedOrigins];
  }

  validate(origin: string): OriginValidationResult {
    return validateOrigin(origin, this.allowedOrigins);
  }

  isAllowed(origin: string): boolean {
    return this.validate(origin).allowed;
  }

  assertAllowed(origin: string): void {
    const result = this.validate(origin);
    if (!result.allowed) {
      throw new Error(result.reason || `Unauthorized origin: ${origin}`);
    }
  }

  checkMessageEvent(
    event: Pick<MessageEvent, 'origin' | 'source'>,
    expectedSource?: MessageEventSource | null
  ): OriginValidationResult {
    const originCheck = this.validate(event.origin);
    if (!originCheck.allowed) {
      return originCheck;
    }
    if (expectedSource !== undefined && event.source !== expectedSource) {
      return { allowed: false, reason: 'Message event source does not match expected window' };
    }
    return originCheck;
  }
}
