import { z } from 'zod';

export const ProjectVisibilitySchema = z.enum(['public', 'private', 'unlisted']);

export const ProjectSchema = z.object({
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

export const TemplateSchema = z.object({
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

export const CollaborationMessageSchema = z.object({
  type: z.enum(['cursor', 'selection', 'presence', 'sync']),
  userId: z.string(),
  userName: z.string(),
  userColor: z.string(),
  payload: z.unknown(),
  timestamp: z.number(),
});

export type CollaborationMessage = z.infer<typeof CollaborationMessageSchema>;

export const EmbedConfigSchema = z.object({
  theme: z.enum(['light', 'dark', 'auto']).default('auto'),
  view: z.enum(['editor', 'preview', 'split', 'tests']).default('split'),
  autorun: z.enum(['none', 'tests', 'preview']).default('none'),
  readonly: z.boolean().default(false),
  showToolbar: z.boolean().default(true),
  height: z.string().default('600px'),
});

export type EmbedConfig = z.infer<typeof EmbedConfigSchema>;

export const BuildResultSchema = z.object({
  chunks: z.array(
    z.object({
      name: z.string(),
      type: z.enum(['js', 'css', 'asset']),
      size: z.number(),
      gzipSize: z.number(),
      brotliSize: z.number(),
      code: z.string(),
      modules: z.array(
        z.object({
          id: z.string(),
          size: z.number(),
        })
      ),
    })
  ),
  totalSize: z.number(),
  totalGzipSize: z.number(),
  totalBrotliSize: z.number(),
  buildTime: z.number(),
  warnings: z.array(z.string()),
  errors: z.array(z.string()),
});

export type BuildResult = z.infer<typeof BuildResultSchema>;

export const TestResultSchema = z.object({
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
});

export type TestResult = z.infer<typeof TestResultSchema>;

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

export function createProjectId(): string {
  return `vue-${Math.random().toString(36).substring(2, 9)}`;
}

export function createTemplateId(): string {
  return `tpl-${Math.random().toString(36).substring(2, 9)}`;
}

export * from './capabilities';
