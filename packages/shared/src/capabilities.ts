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
