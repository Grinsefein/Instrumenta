import type { Request } from 'express';
import type { DocRole } from '../../../src/lib/types.ts';
import type { UserDTO, UserRepository } from '../shared/index.ts';
import type { WorkspaceStore } from '../store.ts';

export interface Identity {
  kind: 'authenticated' | 'demo' | 'anonymous';
  email: string;
  name: string;
  isAuthenticated: boolean;
  user: UserDTO | null;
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

export function canViewDocInList(
  store: WorkspaceStore,
  users: UserRepository,
  docId: string,
  identity: Identity,
): boolean {
  const meta = store.getDocMeta(docId);
  if (!meta) return false;
  if (!isRegisteredEmail(meta.ownerEmail, users)) return true;
  if (identity.kind !== 'authenticated') return false;
  return store.getExplicitRoleForUser(docId, identity.email) !== null;
}

/**
 * Resolves the caller's role for a document. Unauthenticated callers can never
 * own or edit documents owned by a registered account (unless granted via an
 * active non-expired share link), and other registered accounts must be
 * explicitly shared or use an active share link.
 */
export function resolveDocRole(
  store: WorkspaceStore,
  users: UserRepository,
  docId: string,
  identity: Identity,
): DocRole {
  const meta = store.getDocMeta(docId);
  if (!meta) return 'viewer';
  const ownerIsRegistered = isRegisteredEmail(meta.ownerEmail, users);
  const linkRole = resolveLinkRole(meta);
  if (identity.kind === 'authenticated') {
    const explicit = store.getExplicitRoleForUser(docId, identity.email);
    if (explicit) return explicit;
    if (linkRole) return linkRole;
    return ownerIsRegistered ? 'viewer' : 'editor';
  }
  if (ownerIsRegistered) {
    return linkRole ?? 'viewer';
  }
  if (identity.kind === 'demo') {
    return store.getRoleForUser(docId, identity.email);
  }
  const role = store.getRoleForUser(docId, '');
  return role === 'owner' ? 'viewer' : role;
}
