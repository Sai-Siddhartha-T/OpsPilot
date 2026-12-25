export const ROLES = [
  'owner',
  'admin',
  'engineering_manager',
  'developer',
  'sre',
  'security',
  'viewer',
] as const;

export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'org:manage',
  'org:read',
  'workspace:manage',
  'workspace:read',
  'team:manage',
  'member:invite',
  'member:manage',
  'project:manage',
  'project:read',
  'sprint:manage',
  'workitem:create',
  'workitem:update',
  'workitem:delete',
  'comment:create',
  'incident:manage',
  'release:manage',
  'security:manage',
  'github:manage',
  'github:read',
  'ai:invoke',
  'ai:approve_standard',
  'ai:approve_high_risk',
  'audit:read',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ALL_PERMISSIONS: readonly Permission[] = [...PERMISSIONS];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: ALL_PERMISSIONS,
  admin: ALL_PERMISSIONS.filter((p) => p !== 'org:manage'),
  engineering_manager: [
    'org:read',
    'workspace:read',
    'team:manage',
    'member:invite',
    'project:manage',
    'project:read',
    'sprint:manage',
    'workitem:create',
    'workitem:update',
    'workitem:delete',
    'comment:create',
    'release:manage',
    'github:read',
    'ai:invoke',
    'ai:approve_standard',
    'audit:read',
  ],
  developer: [
    'org:read',
    'workspace:read',
    'project:read',
    'workitem:create',
    'workitem:update',
    'comment:create',
    'github:read',
    'ai:invoke',
  ],
  sre: [
    'org:read',
    'workspace:read',
    'project:read',
    'workitem:create',
    'workitem:update',
    'comment:create',
    'incident:manage',
    'release:manage',
    'github:read',
    'ai:invoke',
    'ai:approve_standard',
  ],
  security: [
    'org:read',
    'workspace:read',
    'project:read',
    'workitem:create',
    'comment:create',
    'security:manage',
    'github:read',
    'ai:invoke',
    'ai:approve_standard',
    'audit:read',
  ],
  viewer: ['org:read', 'workspace:read', 'project:read', 'github:read'],
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function hasAllPermissions(role: Role, permissions: readonly Permission[]): boolean {
  return permissions.every((permission) => hasPermission(role, permission));
}
