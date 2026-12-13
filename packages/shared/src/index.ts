export * from './schemas.js';
export * from './capabilities.js';
export * from './settings.js';
export * from './plugins.js';
export * from './repro.js';
export * from './diagnostics.js';

export function createProjectId(): string {
  return `vue-${Math.random().toString(36).substring(2, 9)}`;
}

export function createTemplateId(): string {
  return `tpl-${Math.random().toString(36).substring(2, 9)}`;
}
