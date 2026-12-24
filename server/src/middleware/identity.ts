import type { Request } from 'express';
import type { DocMeta, DocRole, EffectiveDocRole } from '../../../src/lib/types.ts';
import { isRoleAtLeast } from '../../../src/lib/security/sanitize.ts';
import type { UserDTO, UserRepository } from '../shared/index.ts';
import type { WorkspaceStore } from '../store.ts';

export interface Identity {
  kind: 'authenticated' | 'demo' | 'anonymous';
  email: string;
  name: string;
  isAuthenticated: boolean;
  user: UserDTO | null;
}

export function isDemoSeedPublic(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.WORKDESK_DEMO_SEED_PUBLIC?.trim().toLowerCase() === 'true';
}

export function isDownloadCopyPrintBlocked(
  meta: Pick<DocMeta, 'disableDownloadCopyPrint' | 'securityRestrictions'>,
  role: EffectiveDocRole,
): boolean {
  const restricted = Boolean(
    meta.securityRestrictions?.disableViewerDownloadPrintCopy ?? meta.disableDownloadCopyPrint,
  );
  return restricted && !isRoleAtLeast(role, 'editor');
}

export function syntheticUserEmail(user: UserDTO): string {
  if (user.email) return user.email;
  return `${user.username || user.id}@users.lateinlabs.local`;
}

/**
 * Legacy demo identity resolution for unauthenticated requests.
 * A supplied email that matches a registered account is never trusted:
 * it degrades to `anonymous` so callers cannot spoof authenticated users.
 */
export function resolveSuppliedIdentity(
  suppliedEmail: unknown,
  suppliedName: unknown,
  users: UserRepository,
): Identity {
  const email = typeof suppliedEmail === 'string' ? suppliedEmail.trim().toLowerCase() : '';
  const name =
    typeof suppliedName === 'string' && suppliedName.trim()
      ? suppliedName.trim().slice(0, 80)
      : email
        ? email.split('@')[0]
        : 'Anonymous';
  if (email && users.getRecordByEmail(email)) {
    return { kind: 'anonymous', email: '', name: 'Anonymous', isAuthenticated: false, user: null };
  }
  if (email) {
    return { kind: 'demo', email, name, isAuthenticated: false, user: null };
  }
  return { kind: 'anonymous', email: '', name: 'Anonymous', isAuthenticated: false, user: null };
}

export function resolveIdentity(req: Request, users: UserRepository): Identity {
  if (req.user) {
    const user = req.user;
    return {
      kind: 'authenticated',
      email: syntheticUserEmail(user),
      name: user.name || user.username || 'User',
      isAuthenticated: true,
      user,
    };
  }
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const query = (req.query && typeof req.query === 'object' ? req.query : {}) as Record<string, unknown>;
  const suppliedEmail =
    query.userEmail ?? body.userEmail ?? body.ownerEmail ?? body.authorEmail ?? body.actorEmail;
  const suppliedName =
    query.userName ?? body.userName ?? body.ownerName ?? body.authorName ?? body.actorName;
  return resolveSuppliedIdentity(suppliedEmail, suppliedName, users);
}

export function isRegisteredEmail(email: string, users: UserRepository): boolean {
  if (!email) return false;
  return Boolean(users.getRecordByEmail(email));
}

function resolveLinkRole(meta: { linkAccess?: string; linkRole?: DocRole; linkExpiresAt?: number | null }): DocRole | null {
  if (meta.linkAccess !== 'anyone') return null;
  if (typeof meta.linkExpiresAt === 'number' && meta.linkExpiresAt > 0 && Date.now() > meta.linkExpiresAt) {
    return null;
  }
  const role = meta.linkRole ?? 'viewer';
  return role === 'owner' ? 'viewer' : role;
}

/**
 * Private-by-default listing filter: a document appears in GET /api/docs only
 * if the caller owns it, has an explicit collaborator grant, or the document is
 * explicitly tagged `isPublicDemo: true` while `WORKDESK_DEMO_SEED_PUBLIC=true`.
 */
export function canViewDocInList(
  store: WorkspaceStore,
  users: UserRepository,
  docId: string,
  identity: Identity,
): boolean {
  const meta = store.getDocMeta(docId);
  if (!meta) return false;
  if (meta.isPublicDemo === true && isDemoSeedPublic()) {
    return true;
  }
  const ownerIsRegistered = isRegisteredEmail(meta.ownerEmail, users);
  if (ownerIsRegistered) {
    return identity.kind === 'authenticated' && store.getExplicitRoleForUser(docId, identity.email) !== null;
  }
  if (identity.kind === 'authenticated' || identity.kind === 'demo') {
    return store.getExplicitRoleForUser(docId, identity.email) !== null;
  }
  return false;
}

/**
 * Resolves the caller's effective role for a document (private-by-default `'none'`).
 * Non-owners without an explicit grant, active share link, or explicit
 * `isPublicDemo: true` exemption (gated by `WORKDESK_DEMO_SEED_PUBLIC=true`)
 * always resolve to `'none'`.
 */
export function resolveDocRole(
  store: WorkspaceStore,
  users: UserRepository,
  docId: string,
  identity: Identity,
): EffectiveDocRole {
  const meta = store.getDocMeta(docId);
  if (!meta) return 'none';
  const ownerIsRegistered = isRegisteredEmail(meta.ownerEmail, users);
  const linkRole = resolveLinkRole(meta);
  const demoExemption = meta.isPublicDemo === true && isDemoSeedPublic();

  if (identity.kind === 'authenticated') {
    const explicit = store.getExplicitRoleForUser(docId, identity.email);
    if (explicit) return explicit;
    if (linkRole) return linkRole;
    return demoExemption ? 'editor' : 'none';
  }
  if (ownerIsRegistered) {
    return linkRole ?? (demoExemption ? 'editor' : 'none');
  }
  if (identity.kind === 'demo') {
    const explicit = store.getExplicitRoleForUser(docId, identity.email);
    if (explicit) return explicit;
    if (linkRole) return linkRole;
    return demoExemption ? 'editor' : 'none';
  }
  if (linkRole) return linkRole;
  return demoExemption ? 'editor' : 'none';
}
