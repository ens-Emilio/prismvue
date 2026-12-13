import { z } from 'zod';

/**
 * Open Core plan tiers:
 * - `oss`: Self-hosted / local-only MIT core
 * - `free`: Managed cloud free tier
 * - `pro`: Individual Pro subscription
 * - `team`: Team subscription
 * - `enterprise`: Custom Enterprise / Self-Hosted EE license
 */
export const PlanTierSchema = z.enum(['oss', 'free', 'pro', 'team', 'enterprise']);
export type PlanTier = z.infer<typeof PlanTierSchema>;

export const PrismCapabilitiesSchema = z.object({
  tier: PlanTierSchema,
  localIndexedDb: z.boolean(),
  fileSystemSync: z.boolean(),
  publicCloudProjects: z.number().int(), // -1 = unlimited
  privateCloudWorkspaces: z.boolean(),
  maxPrivateTemplates: z.number().int(), // -1 = unlimited
  maxYjsPeersPerRoom: z.number().int(), // -1 = unlimited
  watermarkFreeEmbeds: z.boolean(),
  maxEmbedDomains: z.number().int(), // -1 = unlimited
  githubBidirectionalSync: z.boolean(),
  ssoRbac: z.boolean(),
});

export type PrismCapabilities = z.infer<typeof PrismCapabilitiesSchema>;

/**
 * Unified feature flags differentiating Open Core (MIT) vs Managed Cloud / Enterprise
 * without duplicating billing or tier checks across UI and runtime packages.
 */
export const FeatureFlagSchema = z.enum([
  // Open Core (always available in OSS & Cloud)
  'localIndexedDb',
  'fileSystemSync',
  'pluginSystem',
  'performanceMonitor',
  'localTelemetry',
  'minimalRepro',
  'vitestBrowserMode',
  'rolldownBuild',
  'realtimeCollab',
  // Cloud / Commercial capabilities
  'publicCloudProjects',
  'privateCloudWorkspaces',
  'privateTemplates',
  'watermarkFreeEmbeds',
  'customEmbedDomains',
  'githubBidirectionalSync',
  'ssoRbac',
]);

export type FeatureFlag = z.infer<typeof FeatureFlagSchema>;

export const FeatureFlagsSchema = z.object({
  localIndexedDb: z.boolean(),
  fileSystemSync: z.boolean(),
  pluginSystem: z.boolean(),
  performanceMonitor: z.boolean(),
  localTelemetry: z.boolean(),
  minimalRepro: z.boolean(),
  vitestBrowserMode: z.boolean(),
  rolldownBuild: z.boolean(),
  realtimeCollab: z.boolean(),
  publicCloudProjects: z.boolean(),
  privateCloudWorkspaces: z.boolean(),
  privateTemplates: z.boolean(),
  watermarkFreeEmbeds: z.boolean(),
  customEmbedDomains: z.boolean(),
  githubBidirectionalSync: z.boolean(),
  ssoRbac: z.boolean(),
});

export type FeatureFlags = z.infer<typeof FeatureFlagsSchema>;

const CAPABILITY_MATRIX: Record<PlanTier, PrismCapabilities> = {
  oss: {
    tier: 'oss',
    localIndexedDb: true,
    fileSystemSync: true,
    publicCloudProjects: 0,
    privateCloudWorkspaces: false,
    maxPrivateTemplates: 0,
    maxYjsPeersPerRoom: 3,
    watermarkFreeEmbeds: false,
    maxEmbedDomains: 0,
    githubBidirectionalSync: false,
    ssoRbac: false,
  },
  free: {
    tier: 'free',
    localIndexedDb: true,
    fileSystemSync: true,
    publicCloudProjects: 15,
    privateCloudWorkspaces: false,
    maxPrivateTemplates: 0,
    maxYjsPeersPerRoom: 3,
    watermarkFreeEmbeds: false,
    maxEmbedDomains: 0,
    githubBidirectionalSync: false,
    ssoRbac: false,
  },
  pro: {
    tier: 'pro',
    localIndexedDb: true,
    fileSystemSync: true,
    publicCloudProjects: -1,
    privateCloudWorkspaces: true,
    maxPrivateTemplates: 5,
    maxYjsPeersPerRoom: 12,
    watermarkFreeEmbeds: true,
    maxEmbedDomains: 3,
    githubBidirectionalSync: true,
    ssoRbac: false,
  },
  team: {
    tier: 'team',
    localIndexedDb: true,
    fileSystemSync: true,
    publicCloudProjects: -1,
    privateCloudWorkspaces: true,
    maxPrivateTemplates: -1,
    maxYjsPeersPerRoom: 50,
    watermarkFreeEmbeds: true,
    maxEmbedDomains: -1,
    githubBidirectionalSync: true,
    ssoRbac: true,
  },
  enterprise: {
    tier: 'enterprise',
    localIndexedDb: true,
    fileSystemSync: true,
    publicCloudProjects: -1,
    privateCloudWorkspaces: true,
    maxPrivateTemplates: -1,
    maxYjsPeersPerRoom: -1,
    watermarkFreeEmbeds: true,
    maxEmbedDomains: -1,
    githubBidirectionalSync: true,
    ssoRbac: true,
  },
};

/**
 * Resolves runtime capabilities for a given plan tier.
 * Core OSS components consume capabilities rather than hardcoding billing checks.
 */
export function resolveCapabilities(tier: PlanTier = 'oss'): PrismCapabilities {
  return CAPABILITY_MATRIX[tier] ?? CAPABILITY_MATRIX.oss;
}

export const OSS_DEFAULT_CAPABILITIES: PrismCapabilities = CAPABILITY_MATRIX.oss;

/**
 * Evaluates whether a unified feature flag is enabled for the given capabilities.
 */
export function isFeatureEnabled(capabilities: PrismCapabilities, flag: FeatureFlag): boolean {
  switch (flag) {
    case 'localIndexedDb':
      return capabilities.localIndexedDb;
    case 'fileSystemSync':
      return capabilities.fileSystemSync;
    case 'pluginSystem':
    case 'performanceMonitor':
    case 'localTelemetry':
    case 'minimalRepro':
    case 'vitestBrowserMode':
    case 'rolldownBuild':
      return true;
    case 'realtimeCollab':
      return capabilities.maxYjsPeersPerRoom !== 0;
    case 'publicCloudProjects':
      return capabilities.publicCloudProjects !== 0;
    case 'privateCloudWorkspaces':
      return capabilities.privateCloudWorkspaces;
    case 'privateTemplates':
      return capabilities.maxPrivateTemplates !== 0;
    case 'watermarkFreeEmbeds':
      return capabilities.watermarkFreeEmbeds;
    case 'customEmbedDomains':
      return capabilities.maxEmbedDomains !== 0;
    case 'githubBidirectionalSync':
      return capabilities.githubBidirectionalSync;
    case 'ssoRbac':
      return capabilities.ssoRbac;
  }
}

/**
 * Resolves all feature flags at once from either a capabilities object or a plan tier.
 */
export function resolveFeatureFlags(
  capabilitiesOrTier: PrismCapabilities | PlanTier = 'oss'
): FeatureFlags {
  const capabilities =
    typeof capabilitiesOrTier === 'string'
      ? resolveCapabilities(capabilitiesOrTier)
      : capabilitiesOrTier;

  return {
    localIndexedDb: isFeatureEnabled(capabilities, 'localIndexedDb'),
    fileSystemSync: isFeatureEnabled(capabilities, 'fileSystemSync'),
    pluginSystem: isFeatureEnabled(capabilities, 'pluginSystem'),
    performanceMonitor: isFeatureEnabled(capabilities, 'performanceMonitor'),
    localTelemetry: isFeatureEnabled(capabilities, 'localTelemetry'),
    minimalRepro: isFeatureEnabled(capabilities, 'minimalRepro'),
    vitestBrowserMode: isFeatureEnabled(capabilities, 'vitestBrowserMode'),
    rolldownBuild: isFeatureEnabled(capabilities, 'rolldownBuild'),
    realtimeCollab: isFeatureEnabled(capabilities, 'realtimeCollab'),
    publicCloudProjects: isFeatureEnabled(capabilities, 'publicCloudProjects'),
    privateCloudWorkspaces: isFeatureEnabled(capabilities, 'privateCloudWorkspaces'),
    privateTemplates: isFeatureEnabled(capabilities, 'privateTemplates'),
    watermarkFreeEmbeds: isFeatureEnabled(capabilities, 'watermarkFreeEmbeds'),
    customEmbedDomains: isFeatureEnabled(capabilities, 'customEmbedDomains'),
    githubBidirectionalSync: isFeatureEnabled(capabilities, 'githubBidirectionalSync'),
    ssoRbac: isFeatureEnabled(capabilities, 'ssoRbac'),
  };
}

export function isOpenCoreTier(tier: PlanTier): boolean {
  return tier === 'oss';
}

export function isCloudTier(tier: PlanTier): boolean {
  return tier !== 'oss';
}

/**
 * Checks whether a numeric capability limit (-1 = unlimited, 0 = disabled) permits `currentCount + 1`.
 */
export function isWithinCapabilityLimit(limit: number, currentCount: number): boolean {
  if (limit === -1) return true;
  if (limit <= 0) return false;
  return currentCount < limit;
}
