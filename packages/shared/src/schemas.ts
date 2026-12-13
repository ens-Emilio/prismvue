import { z } from 'zod';
import {
  FeatureFlagSchema,
  FeatureFlagsSchema,
  PlanTierSchema,
  PrismCapabilitiesSchema,
} from './capabilities.js';
import { WorkspaceSettingsSchema } from './settings.js';

export const SCHEMA_VERSION = '2.0.0' as const;

export const SchemaVersionSchema = z.literal(SCHEMA_VERSION);
export type SchemaVersion = z.infer<typeof SchemaVersionSchema>;

export function createVersionedSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    schemaVersion: z.string().default(SCHEMA_VERSION),
    data: dataSchema,
  });
}

// ---------------------------------------------------------------------------
// Project & User
// ---------------------------------------------------------------------------

export const ProjectVisibilitySchema = z.enum(['public', 'private', 'unlisted']);

export const ProjectSchema = z.object({
  schemaVersion: z.string().default(SCHEMA_VERSION).optional(),
  id: z.string(),
  title: z.string(),
  ownerId: z.string(),
  visibility: ProjectVisibilitySchema,
  templateBase: z.string(),
  dependencies: z.record(z.string()),
  files: z.record(z.string()),
  updatedAt: z.string().datetime(),
  createdAt: z.string().datetime().optional(),
});

export type Project = z.infer<typeof ProjectSchema>;
export type ProjectVisibility = z.infer<typeof ProjectVisibilitySchema>;

export const ProjectCreateInputSchema = ProjectSchema.omit({
  id: true,
  updatedAt: true,
  createdAt: true,
});

export type ProjectCreateInput = z.infer<typeof ProjectCreateInputSchema>;

export const ProjectUpdateInputSchema = ProjectSchema.partial().omit({
  id: true,
  ownerId: true,
  createdAt: true,
});

export type ProjectUpdateInput = z.infer<typeof ProjectUpdateInputSchema>;

export const UserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  name: z.string().optional(),
  avatarUrl: z.string().url().optional(),
  githubId: z.string().optional(),
  subscriptionTier: z.enum(['free', 'pro', 'team', 'enterprise']),
  createdAt: z.string().datetime(),
});

export type User = z.infer<typeof UserSchema>;

// ---------------------------------------------------------------------------
// Template
// ---------------------------------------------------------------------------

export const TemplateSchema = z.object({
  schemaVersion: z.string().default(SCHEMA_VERSION).optional(),
  id: z.string(),
  name: z.string(),
  description: z.string(),
  category: z.string(),
  tags: z.array(z.string()),
  thumbnailUrl: z.string().url().optional(),
  files: z.record(z.string()),
  dependencies: z.record(z.string()),
  isOfficial: z.boolean(),
  createdBy: z.string().optional(),
  createdAt: z.string().datetime(),
});

export type Template = z.infer<typeof TemplateSchema>;

// ---------------------------------------------------------------------------
// Collaboration
// ---------------------------------------------------------------------------

export const CollaborationMessageSchema = z.object({
  type: z.enum(['cursor', 'selection', 'presence', 'sync']),
  userId: z.string(),
  userName: z.string(),
  userColor: z.string(),
  payload: z.unknown(),
  timestamp: z.number(),
});

export type CollaborationMessage = z.infer<typeof CollaborationMessageSchema>;

export const CollaborationRoomConfigSchema = z.object({
  schemaVersion: z.string().default(SCHEMA_VERSION).optional(),
  roomId: z.string().min(1),
  projectId: z.string().min(1),
  serverUrl: z.string().url().optional(),
  maxPeers: z.number().int().min(-1).default(3),
  readOnly: z.boolean().default(false),
  allowAnonymous: z.boolean().default(true),
  authToken: z.string().optional(),
  awarenessThrottleMs: z.number().int().min(16).max(2000).default(50),
  reconnect: z.boolean().default(true),
});

export type CollaborationRoomConfig = z.infer<typeof CollaborationRoomConfigSchema>;

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------

export const DiagnosticSeveritySchema = z.enum(['error', 'warning', 'info', 'hint']);
export type DiagnosticSeverity = z.infer<typeof DiagnosticSeveritySchema>;

export const DiagnosticRangeSchema = z.object({
  startLine: z.number().int().min(1),
  startColumn: z.number().int().min(1),
  endLine: z.number().int().min(1),
  endColumn: z.number().int().min(1),
});

export type DiagnosticRange = z.infer<typeof DiagnosticRangeSchema>;

export const DiagnosticSchema = z.object({
  id: z.string().optional(),
  file: z.string(),
  message: z.string(),
  severity: DiagnosticSeveritySchema,
  source: z.enum(['vue', 'ts', 'eslint', 'vite', 'vitest', 'plugin', 'runtime']).default('vue'),
  code: z.union([z.string(), z.number()]).optional(),
  range: DiagnosticRangeSchema.optional(),
  suggestion: z.string().optional(),
  timestamp: z.number().optional(),
});

export type Diagnostic = z.infer<typeof DiagnosticSchema>;

export const DiagnosticsReportSchema = z.object({
  schemaVersion: z.string().default(SCHEMA_VERSION),
  generatedAt: z.string().datetime(),
  diagnostics: z.array(DiagnosticSchema),
  errorCount: z.number().int().min(0),
  warningCount: z.number().int().min(0),
});

export type DiagnosticsReport = z.infer<typeof DiagnosticsReportSchema>;

// ---------------------------------------------------------------------------
// BuildResult (with eliminatedModules & treemap)
// ---------------------------------------------------------------------------

export const BuildModuleSchema = z.object({
  id: z.string(),
  size: z.number(),
});

export const BuildChunkSchema = z.object({
  name: z.string(),
  type: z.enum(['js', 'css', 'asset']),
  size: z.number(),
  gzipSize: z.number(),
  brotliSize: z.number(),
  code: z.string(),
  modules: z.array(BuildModuleSchema),
});

export const EliminatedModuleSchema = z.object({
  id: z.string(),
  reason: z.enum(['tree-shaken', 'unused-export', 'side-effect-free', 'dead-branch']).default('tree-shaken'),
  estimatedBytesSaved: z.number().min(0),
});

export type EliminatedModule = z.infer<typeof EliminatedModuleSchema>;

export interface TreemapNode {
  name: string;
  path?: string;
  size: number;
  gzipSize?: number;
  children?: TreemapNode[];
}

export const TreemapNodeSchema: z.ZodType<TreemapNode> = z.lazy(() =>
  z.object({
    name: z.string(),
    path: z.string().optional(),
    size: z.number().min(0),
    gzipSize: z.number().min(0).optional(),
    children: z.array(TreemapNodeSchema).optional(),
  })
);

export const BuildResultSchema = z.object({
  schemaVersion: z.string().default(SCHEMA_VERSION).optional(),
  chunks: z.array(BuildChunkSchema),
  totalSize: z.number(),
  totalGzipSize: z.number(),
  totalBrotliSize: z.number(),
  buildTime: z.number(),
  warnings: z.array(z.string()),
  errors: z.array(z.string()),
  eliminatedModules: z.array(EliminatedModuleSchema).optional(),
  treemap: TreemapNodeSchema.optional(),
});

export type BuildResult = z.infer<typeof BuildResultSchema>;

// ---------------------------------------------------------------------------
// TestResult (with coverage & snapshots)
// ---------------------------------------------------------------------------

export const FileCoverageSchema = z.object({
  file: z.string(),
  lines: z.object({ covered: z.number().int().min(0), total: z.number().int().min(0), pct: z.number().min(0).max(100) }),
  branches: z.object({ covered: z.number().int().min(0), total: z.number().int().min(0), pct: z.number().min(0).max(100) }),
  functions: z.object({ covered: z.number().int().min(0), total: z.number().int().min(0), pct: z.number().min(0).max(100) }),
  statements: z.object({ covered: z.number().int().min(0), total: z.number().int().min(0), pct: z.number().min(0).max(100) }),
});

export const TestCoverageSummarySchema = z.object({
  linesPct: z.number().min(0).max(100),
  branchesPct: z.number().min(0).max(100),
  functionsPct: z.number().min(0).max(100),
  statementsPct: z.number().min(0).max(100),
  files: z.array(FileCoverageSchema),
});

export type TestCoverageSummary = z.infer<typeof TestCoverageSummarySchema>;

export const SnapshotSummarySchema = z.object({
  matched: z.number().int().min(0),
  added: z.number().int().min(0),
  updated: z.number().int().min(0),
  failed: z.number().int().min(0),
  obsolete: z.number().int().min(0),
  entries: z
    .array(
      z.object({
        name: z.string(),
        file: z.string(),
        status: z.enum(['matched', 'added', 'updated', 'failed', 'obsolete']),
        expected: z.string().optional(),
        received: z.string().optional(),
      })
    )
    .optional(),
});

export type SnapshotSummary = z.infer<typeof SnapshotSummarySchema>;

export const TestResultSchema = z.object({
  schemaVersion: z.string().default(SCHEMA_VERSION).optional(),
  passed: z.number(),
  failed: z.number(),
  skipped: z.number(),
  total: z.number(),
  duration: z.number(),
  suites: z.array(
    z.object({
      name: z.string(),
      tests: z.array(
        z.object({
          name: z.string(),
          status: z.enum(['pass', 'fail', 'skip']),
          duration: z.number(),
          error: z.string().optional(),
        })
      ),
    })
  ),
  coverage: TestCoverageSummarySchema.optional(),
  snapshots: SnapshotSummarySchema.optional(),
});

export type TestResult = z.infer<typeof TestResultSchema>;

// ---------------------------------------------------------------------------
// EmbedConfig & EmbedEvents
// ---------------------------------------------------------------------------

export const EmbedHighlightRangeSchema = z.union([
  z.string(), // e.g. "10-20" or "5,10-14"
  z.array(z.number().int().min(1)),
]);

export const EmbedTutorialStepSchema = z.object({
  id: z.string(),
  title: z.string(),
  instruction: z.string(),
  targetFile: z.string().optional(),
  hint: z.string().optional(),
});

export const EmbedTutorialConfigSchema = z.object({
  enabled: z.boolean().default(true),
  title: z.string().optional(),
  steps: z.array(EmbedTutorialStepSchema).default([]),
  currentStep: z.number().int().min(0).default(0),
  allowReset: z.boolean().default(true),
});

export const EmbedConfigSchema = z.object({
  schemaVersion: z.string().default(SCHEMA_VERSION).optional(),
  theme: z.enum(['light', 'dark', 'auto']).default('auto'),
  view: z.enum(['editor', 'preview', 'split', 'tests']).default('split'),
  autorun: z.enum(['none', 'tests', 'preview']).default('none'),
  readonly: z.boolean().default(false),
  showToolbar: z.boolean().default(true),
  height: z.string().default('600px'),
  file: z.string().optional(),
  line: z.number().int().min(1).optional(),
  highlight: EmbedHighlightRangeSchema.optional(),
  hideFiles: z.array(z.string()).optional(),
  initialTabs: z.array(z.string()).optional(),
  tutorial: z.union([z.boolean(), EmbedTutorialConfigSchema]).optional(),
  hiddenTests: z.array(z.string()).optional(),
  allowedOrigins: z.array(z.string()).optional(),
});

export type EmbedConfig = z.infer<typeof EmbedConfigSchema>;
export type EmbedConfigInput = z.input<typeof EmbedConfigSchema>;

export const EmbedEventTypeSchema = z.enum([
  'onReady',
  'onFileChange',
  'onTestComplete',
  'onBuildComplete',
  'onDiagnostics',
  'onConsole',
  'onError',
  'onResize',
  'onTutorialStepChange',
]);

export type EmbedEventType = z.infer<typeof EmbedEventTypeSchema>;

export const EmbedReadyEventSchema = z.object({
  type: z.literal('onReady'),
  schemaVersion: z.string().default(SCHEMA_VERSION),
  projectId: z.string(),
  timestamp: z.number(),
});

export const EmbedFileChangeEventSchema = z.object({
  type: z.literal('onFileChange'),
  schemaVersion: z.string().default(SCHEMA_VERSION),
  path: z.string(),
  content: z.string(),
  timestamp: z.number(),
});

export const EmbedTestCompleteEventSchema = z.object({
  type: z.literal('onTestComplete'),
  schemaVersion: z.string().default(SCHEMA_VERSION),
  result: TestResultSchema,
  timestamp: z.number(),
});

export const EmbedBuildCompleteEventSchema = z.object({
  type: z.literal('onBuildComplete'),
  schemaVersion: z.string().default(SCHEMA_VERSION),
  result: BuildResultSchema,
  timestamp: z.number(),
});

export const EmbedDiagnosticsEventSchema = z.object({
  type: z.literal('onDiagnostics'),
  schemaVersion: z.string().default(SCHEMA_VERSION),
  diagnostics: z.array(DiagnosticSchema),
  timestamp: z.number(),
});

export const EmbedConsoleEventSchema = z.object({
  type: z.literal('onConsole'),
  schemaVersion: z.string().default(SCHEMA_VERSION),
  level: z.enum(['log', 'info', 'warn', 'error', 'debug']),
  args: z.array(z.unknown()),
  timestamp: z.number(),
});

export const EmbedErrorEventSchema = z.object({
  type: z.literal('onError'),
  schemaVersion: z.string().default(SCHEMA_VERSION),
  message: z.string(),
  stack: z.string().optional(),
  timestamp: z.number(),
});

export const EmbedResizeEventSchema = z.object({
  type: z.literal('onResize'),
  schemaVersion: z.string().default(SCHEMA_VERSION),
  width: z.number().min(0),
  height: z.number().min(0),
  timestamp: z.number(),
});

export const EmbedTutorialStepChangeEventSchema = z.object({
  type: z.literal('onTutorialStepChange'),
  schemaVersion: z.string().default(SCHEMA_VERSION),
  stepIndex: z.number().int().min(0),
  stepId: z.string(),
  completed: z.boolean(),
  timestamp: z.number(),
});

export const EmbedEventSchema = z.discriminatedUnion('type', [
  EmbedReadyEventSchema,
  EmbedFileChangeEventSchema,
  EmbedTestCompleteEventSchema,
  EmbedBuildCompleteEventSchema,
  EmbedDiagnosticsEventSchema,
  EmbedConsoleEventSchema,
  EmbedErrorEventSchema,
  EmbedResizeEventSchema,
  EmbedTutorialStepChangeEventSchema,
]);

export type EmbedEvent = z.infer<typeof EmbedEventSchema>;

export const EmbedCommandSchema = z.discriminatedUnion('command', [
  z.object({ command: z.literal('runTests'), filter: z.string().optional() }),
  z.object({ command: z.literal('runBuild') }),
  z.object({ command: z.literal('openFile'), path: z.string(), line: z.number().int().min(1).optional() }),
  z.object({ command: z.literal('updateFile'), path: z.string(), content: z.string() }),
  z.object({ command: z.literal('setTheme'), theme: z.enum(['light', 'dark', 'auto']) }),
  z.object({ command: z.literal('resetProject') }),
]);

export type EmbedCommand = z.infer<typeof EmbedCommandSchema>;

// ---------------------------------------------------------------------------
// PluginManifest
// ---------------------------------------------------------------------------

export const PluginPermissionSchema = z.enum([
  'ui:panels',
  'ui:commands',
  'ui:themes',
  'vfs:read',
  'vfs:write',
  'runtime:hooks',
  'settings:read',
  'settings:write',
  'network:fetch',
]);

export type PluginPermission = z.infer<typeof PluginPermissionSchema>;

export const PluginManifestSchema = z.object({
  schemaVersion: z.string().default(SCHEMA_VERSION).optional(),
  id: z
    .string()
    .min(2)
    .regex(/^[a-z0-9][a-z0-9._-]*$/, 'Plugin id must be lowercase alphanumeric with . _ or -'),
  name: z.string().min(1),
  version: z.string().regex(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/, 'Plugin version must be valid semver'),
  description: z.string().optional(),
  author: z.string().optional(),
  homepage: z.string().url().optional(),
  minPrismVersion: z.string().optional(),
  permissions: z.array(PluginPermissionSchema).default([]),
  contributes: z
    .object({
      panels: z.array(z.string()).default([]),
      commands: z.array(z.string()).default([]),
      themes: z.array(z.string()).default([]),
    })
    .optional(),
});

export type PluginManifest = z.infer<typeof PluginManifestSchema>;

// ---------------------------------------------------------------------------
// VFS & Worker Messages
// ---------------------------------------------------------------------------

export const FileSystemEventSchema = z.object({
  type: z.enum(['create', 'update', 'delete', 'rename']),
  path: z.string(),
  content: z.string().optional(),
  oldPath: z.string().optional(),
  timestamp: z.number(),
});

export type FileSystemEvent = z.infer<typeof FileSystemEventSchema>;

export const WorkerMessageSchema = z.object({
  type: z.enum([
    'compile',
    'hmr',
    'test',
    'build',
    'install',
    'diagnostics',
    'log',
    'error',
    'ready',
    'response',
  ]),
  payload: z.unknown(),
  requestId: z.string().optional(),
});

export type WorkerMessage = z.infer<typeof WorkerMessageSchema>;

// Re-export cross-module schemas so consumers importing from schemas.ts have a single entry point
export {
  PlanTierSchema,
  PrismCapabilitiesSchema,
  FeatureFlagSchema,
  FeatureFlagsSchema,
  WorkspaceSettingsSchema,
};
