import type { ComponentType } from 'react';
import {
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  FolderInput,
  FolderOpen,
  Globe,
  History,
  Info,
  Keyboard,
  Link2,
  Mail,
  Maximize2,
  MessageSquare,
  Pencil,
  Printer,
  Redo2,
  Scissors,
  Search,
  Share2,
  ShieldCheck,
  Tag,
  Trash2,
  Undo2,
  Clipboard,
  ClipboardType,
  WifiOff,
  HelpCircle,
} from 'lucide-react';
import type { DocKind, DocMeta, DocRole, SyncStatus } from '../types';
import type { TranslationKey } from '../i18n';

export type SharedDialogKind =
  | null
  | 'makeCopy'
  | 'publishToWeb'
  | 'nameVersion'
  | 'security'
  | 'email'
  | 'shortcuts'
  | 'confirmDelete'
  | 'help';

export interface ActionContext {
  kind: DocKind;
  meta: DocMeta;
  role: DocRole;
  canEdit: boolean;
  blockExport: boolean;
  syncStatus: SyncStatus;
  locale: string;
  t: (key: TranslationKey) => string;
  // Shared chrome handlers wired by EditorShell
  openShare: () => void;
  openMove: () => void;
  openDetails: () => void;
  openComments: () => void;
  openHistory: () => void;
  openCommandPalette: () => void;
  openSharedDialog: (dialog: Exclude<SharedDialogKind, null>) => void;
  toggleOffline: () => void;
  toggleFullscreen: () => void;
  copyShareLink: () => void;
  printDocument: () => void;
  // Editor-supplied core handlers
  onNewFile?: () => void;
  onOpenImport?: () => void;
  onRename?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onCut?: () => void;
  onCopy?: () => void;
  onPaste?: () => void;
  onPastePlain?: () => void;
  onFindReplace?: () => void;
  // Extra boolean flags for editor-specific items (can also use closure)
  hasSelection?: boolean;
}

export interface ActionDefinition {
  id: string;
  /** Hierarchical menu path. Top-level menu id is menuPath[0]; optional intermediate submenu is menuPath[1]; leaf is last element. */
  menuPath: readonly string[];
  labelKey?: TranslationKey;
  label?: string;
  sublabel?: string;
  /** Canonical shortcut using Mod/Ctrl/Alt/Shift, rendered OS-accurately via formatShortcut(). */
  shortcut?: string;
  icon?: ComponentType<{ className?: string }>;
  order?: number;
  dividerBefore?: boolean;
  isVisible?: (ctx: ActionContext) => boolean;
  isEnabled?: (ctx: ActionContext) => boolean;
  disabledReason?: (ctx: ActionContext) => string | undefined;
  isChecked?: (ctx: ActionContext) => boolean;
  run: (ctx: ActionContext) => void;
}

export interface MenuContainerMeta {
  id: string;
  labelKey?: TranslationKey;
  label?: string;
  mnemonic?: string; // single lowercase char for Alt+<key>
  order: number;
  dividerBefore?: boolean;
}

export interface ResolvedMenuItem {
  id: string;
  label: string;
  sublabel?: string;
  shortcut?: string;
  icon?: ComponentType<{ className?: string }>;
  disabled: boolean;
  disabledReason?: string;
  checked?: boolean;
  dividerBefore?: boolean;
  onClick?: () => void;
  children?: ResolvedMenuItem[];
}

export interface ResolvedMenu {
  id: string;
  label: string;
  mnemonic: string;
  items: ResolvedMenuItem[];
}

export interface ResolvedCommand {
  id: string;
  group: string;
  pathLabel: string;
  label: string;
  shortcut?: string;
  icon?: ComponentType<{ className?: string }>;
  disabled: boolean;
  disabledReason?: string;
  checked?: boolean;
  run: () => void;
}

const DEFAULT_MENUS: MenuContainerMeta[] = [
  { id: 'file', labelKey: 'menuFile', mnemonic: 'f', order: 10 },
  { id: 'edit', labelKey: 'menuEdit', mnemonic: 'e', order: 20 },
  { id: 'view', labelKey: 'menuView', mnemonic: 'v', order: 30 },
  { id: 'insert', labelKey: 'menuInsert', mnemonic: 'i', order: 40 },
  { id: 'format', labelKey: 'menuFormat', mnemonic: 'o', order: 50 },
  { id: 'slide', labelKey: 'menuSlide', mnemonic: 's', order: 55 },
  { id: 'arrange', labelKey: 'menuArrange', mnemonic: 'r', order: 58 },
  { id: 'data', labelKey: 'menuData', mnemonic: 'd', order: 60 },
  { id: 'tools', labelKey: 'menuTools', mnemonic: 't', order: 70 },
  { id: 'extensions', labelKey: 'menuExtensions', mnemonic: 'x', order: 80 },
  { id: 'help', labelKey: 'menuHelp', mnemonic: 'h', order: 90 },
];

const DEFAULT_SUBMENUS: Record<string, { labelKey?: TranslationKey; label?: string; order: number; dividerBefore?: boolean }> = {
  'file.new': { labelKey: 'actionNew', order: 10 },
  'file.share': { labelKey: 'share', order: 40, dividerBefore: true },
  'file.download': { labelKey: 'actionDownload', order: 60 },
  'file.history': { labelKey: 'versionHistory', order: 90, dividerBefore: true },
};

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const plat = navigator.platform || navigator.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(plat);
}

/**
 * Formats a canonical shortcut like `Mod+Shift+V` into OS-accurate badges:
 * - macOS: `⌘⇧V`
 * - Windows/Linux: `Ctrl+Shift+V`
 */
export function formatShortcut(shortcut?: string, mac: boolean = isMacPlatform()): string | undefined {
  if (!shortcut) return undefined;
  const normalized = shortcut.replace(/\bCtrl\b/gi, 'Mod');
  const parts = normalized.split('+').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return undefined;
  if (mac) {
    return parts
      .map((p) => {
        const lower = p.toLowerCase();
        if (lower === 'mod' || lower === 'cmd' || lower === 'meta') return '⌘';
        if (lower === 'shift') return '⇧';
        if (lower === 'alt' || lower === 'option') return '⌥';
        return p.length === 1 ? p.toUpperCase() : p;
      })
      .join('');
  }
  return parts
    .map((p) => {
      const lower = p.toLowerCase();
      if (lower === 'mod' || lower === 'cmd' || lower === 'meta') return 'Ctrl';
      if (lower === 'shift') return 'Shift';
      if (lower === 'alt' || lower === 'option') return 'Alt';
      return p.length === 1 ? p.toUpperCase() : p;
    })
    .join('+');
}

export function isExportBlocked(meta: DocMeta, role: DocRole): boolean {
  const canMutate = role === 'owner' || role === 'editor';
  if (canMutate) return false;
  return Boolean(meta.securityRestrictions?.disableViewerDownloadPrintCopy ?? meta.disableDownloadCopyPrint);
}

export function getEditDisabledReason(ctx: ActionContext): string | undefined {
  if (ctx.meta.trashed) return ctx.t('reasonTrashed');
  if (ctx.role !== 'owner' && ctx.role !== 'editor') return ctx.t('reasonReadOnly');
  return undefined;
}

export function getExportDisabledReason(ctx: ActionContext): string | undefined {
  if (ctx.blockExport) return ctx.t('reasonRestrictedExport');
  return undefined;
}

/**
 * Simple fuzzy matcher returning a numeric score (higher is better), or -1 if no match.
 */
export function fuzzyScore(query: string, target: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const text = target.toLowerCase();
  if (text === q) return 1000;
  if (text.startsWith(q)) return 600 - (text.length - q.length) * 0.5;
  const wordIdx = text.indexOf(` ${q}`);
  if (wordIdx >= 0) return 450 - wordIdx;
  const subIdx = text.indexOf(q);
  if (subIdx >= 0) return 300 - subIdx;

  // Multi-term matching
  const terms = q.split(/\s+/).filter(Boolean);
  if (terms.length > 1) {
    let total = 0;
    for (const term of terms) {
      const idx = text.indexOf(term);
      if (idx < 0) return -1;
      total += 120 - Math.min(idx, 60);
    }
    return total;
  }

  // Ordered character subsequence match
  let qi = 0;
  let score = 0;
  let lastMatch = -2;
  for (let ti = 0; ti < text.length && qi < q.length; ti++) {
    if (text[ti] === q[qi]) {
      score += ti === lastMatch + 1 ? 15 : 5;
      if (ti === 0 || text[ti - 1] === ' ' || text[ti - 1] === '›') score += 8;
      lastMatch = ti;
      qi++;
    }
  }
  return qi === q.length ? score : -1;
}

interface TreeNode {
  key: string;
  segment: string;
  action?: ActionDefinition;
  meta?: { labelKey?: TranslationKey; label?: string; order: number; dividerBefore?: boolean };
  children: Map<string, TreeNode>;
  order: number;
}

export class ActionRegistry {
  private actions = new Map<string, ActionDefinition>();
  private menuMeta = new Map<string, MenuContainerMeta>();
  private submenuMeta = new Map<string, { labelKey?: TranslationKey; label?: string; order: number; dividerBefore?: boolean }>();

  constructor() {
    for (const m of DEFAULT_MENUS) this.menuMeta.set(m.id, m);
    for (const [k, v] of Object.entries(DEFAULT_SUBMENUS)) this.submenuMeta.set(k, v);
  }

  defineMenu(meta: MenuContainerMeta): void {
    this.menuMeta.set(meta.id, meta);
  }

  defineSubmenu(
    pathKey: string,
    meta: { labelKey?: TranslationKey; label?: string; order: number; dividerBefore?: boolean },
  ): void {
    this.submenuMeta.set(pathKey, meta);
  }

  register(action: ActionDefinition): void {
    this.actions.set(action.id, action);
  }

  registerMany(actions: ActionDefinition[]): void {
    for (const a of actions) this.actions.set(a.id, a);
  }

  getAll(): ActionDefinition[] {
    return Array.from(this.actions.values());
  }

  resolveMenus(ctx: ActionContext): ResolvedMenu[] {
    const mac = isMacPlatform();
    const topBuckets = new Map<string, TreeNode>();

    for (const action of this.actions.values()) {
      if (action.menuPath.length === 0) continue;
      if (action.isVisible && !action.isVisible(ctx)) continue;

      const topId = action.menuPath[0];
      if (!topBuckets.has(topId)) {
        const meta = this.menuMeta.get(topId);
        topBuckets.set(topId, {
          key: topId,
          segment: topId,
          children: new Map(),
          order: meta?.order ?? 100,
        });
      }
      let cursor = topBuckets.get(topId)!;

      for (let i = 1; i < action.menuPath.length; i++) {
        const seg = action.menuPath[i];
        const pathKey = action.menuPath.slice(0, i + 1).join('.');
        const isLeaf = i === action.menuPath.length - 1;
        if (!cursor.children.has(seg)) {
          const sm = this.submenuMeta.get(pathKey);
          cursor.children.set(seg, {
            key: pathKey,
            segment: seg,
            meta: sm,
            children: new Map(),
            order: sm?.order ?? action.order ?? 100,
          });
        }
        const node = cursor.children.get(seg)!;
        if (isLeaf) {
          node.action = action;
          node.order = action.order ?? node.order;
        }
        cursor = node;
      }
    }

    const resolveLabel = (node: TreeNode): string => {
      if (node.action) {
        if (node.action.labelKey) return ctx.t(node.action.labelKey);
        if (node.action.label) return node.action.label;
      }
      if (node.meta?.labelKey) return ctx.t(node.meta.labelKey);
      if (node.meta?.label) return node.meta.label;
      return node.segment;
    };

    const toMenuItem = (node: TreeNode): ResolvedMenuItem | null => {
      const childNodes = Array.from(node.children.values()).sort((a, b) => a.order - b.order);
      const children = childNodes
        .map((ch) => toMenuItem(ch))
        .filter((x): x is ResolvedMenuItem => x !== null);

      const action = node.action;
      if (children.length > 0) {
        const allDisabled = children.every((c) => c.disabled);
        const containerDisabled = action?.isEnabled ? !action.isEnabled(ctx) : allDisabled;
        return {
          id: node.key,
          label: resolveLabel(node),
          icon: action?.icon,
          disabled: containerDisabled,
          disabledReason: containerDisabled ? action?.disabledReason?.(ctx) : undefined,
          dividerBefore: action?.dividerBefore ?? node.meta?.dividerBefore,
          children,
        };
      }

      if (!action) return null;
      const enabled = action.isEnabled ? action.isEnabled(ctx) : true;
      return {
        id: action.id,
        label: resolveLabel(node),
        sublabel: action.sublabel,
        shortcut: formatShortcut(action.shortcut, mac),
        icon: action.icon,
        disabled: !enabled,
        disabledReason: !enabled ? action.disabledReason?.(ctx) : undefined,
        checked: action.isChecked ? action.isChecked(ctx) : undefined,
        dividerBefore: action.dividerBefore,
        onClick: () => action.run(ctx),
      };
    };

    return Array.from(topBuckets.values())
      .sort((a, b) => a.order - b.order)
      .map((top) => {
        const meta = this.menuMeta.get(top.segment);
        const items = Array.from(top.children.values())
          .sort((a, b) => a.order - b.order)
          .map((n) => toMenuItem(n))
          .filter((x): x is ResolvedMenuItem => x !== null);
        if (items.length === 0) return null;
        const label = meta?.labelKey ? ctx.t(meta.labelKey) : meta?.label ?? top.segment;
        return {
          id: top.segment,
          label,
          mnemonic: (meta?.mnemonic ?? label[0] ?? '').toLowerCase(),
          items,
        };
      })
      .filter((m): m is ResolvedMenu => m !== null);
  }

  resolveCommands(ctx: ActionContext): ResolvedCommand[] {
    const mac = isMacPlatform();
    const commands: ResolvedCommand[] = [];
    for (const action of this.actions.values()) {
      if (action.isVisible && !action.isVisible(ctx)) continue;
      const enabled = action.isEnabled ? action.isEnabled(ctx) : true;
      const topId = action.menuPath[0] ?? 'other';
      const topMeta = this.menuMeta.get(topId);
      const group = topMeta?.labelKey ? ctx.t(topMeta.labelKey) : topMeta?.label ?? topId;

      const trail: string[] = [group];
      for (let i = 1; i < action.menuPath.length - 1; i++) {
        const pathKey = action.menuPath.slice(0, i + 1).join('.');
        const sm = this.submenuMeta.get(pathKey);
        trail.push(sm?.labelKey ? ctx.t(sm.labelKey) : sm?.label ?? action.menuPath[i]);
      }

      const label = action.labelKey ? ctx.t(action.labelKey) : action.label ?? action.id;
      commands.push({
        id: action.id,
        group,
        pathLabel: trail.join(' › '),
        label,
        shortcut: formatShortcut(action.shortcut, mac),
        icon: action.icon,
        disabled: !enabled,
        disabledReason: !enabled ? action.disabledReason?.(ctx) : undefined,
        checked: action.isChecked ? action.isChecked(ctx) : undefined,
        run: () => action.run(ctx),
      });
    }
    return commands;
  }
}

/**
 * Registers every shared Google-Workspace-grade action once in EditorShell.
 * Editors only need to register their app-specific items (Insert/Format/Data/Slide/Arrange/Tools/Extensions + Download formats).
 */
export function registerSharedActions(registry: ActionRegistry): void {
  registry.registerMany([
    // --- FILE ---
    {
      id: 'file.new.blank',
      menuPath: ['file', 'new', 'blank'],
      labelKey: 'actionNew',
      icon: FilePlus2,
      order: 10,
      isVisible: (ctx) => Boolean(ctx.onNewFile),
      run: (ctx) => ctx.onNewFile?.(),
    },
    {
      id: 'file.open',
      menuPath: ['file', 'open'],
      labelKey: 'actionOpen',
      shortcut: 'Mod+O',
      icon: FolderOpen,
      order: 20,
      isVisible: (ctx) => Boolean(ctx.onOpenImport),
      isEnabled: (ctx) => ctx.canEdit,
      disabledReason: getEditDisabledReason,
      run: (ctx) => ctx.onOpenImport?.(),
    },
    {
      id: 'file.makeCopy',
      menuPath: ['file', 'makeCopy'],
      labelKey: 'actionMakeCopy',
      icon: Copy,
      order: 30,
      isEnabled: (ctx) => !ctx.blockExport,
      disabledReason: getExportDisabledReason,
      run: (ctx) => ctx.openSharedDialog('makeCopy'),
    },
    {
      id: 'file.share.dialog',
      menuPath: ['file', 'share', 'dialog'],
      labelKey: 'actionShareWithOthers',
      icon: Share2,
      order: 10,
      run: (ctx) => ctx.openShare(),
    },
    {
      id: 'file.share.copyLink',
      menuPath: ['file', 'share', 'copyLink'],
      labelKey: 'actionCopyLink',
      icon: Link2,
      order: 20,
      run: (ctx) => ctx.copyShareLink(),
    },
    {
      id: 'file.publishWeb',
      menuPath: ['file', 'publishWeb'],
      labelKey: 'actionPublishWeb',
      icon: Globe,
      order: 45,
      isEnabled: (ctx) => ctx.role === 'owner' || ctx.role === 'editor' || ctx.meta.linkAccess === 'anyone',
      disabledReason: (ctx) =>
        ctx.role !== 'owner' && ctx.role !== 'editor' ? ctx.t('reasonReadOnly') : undefined,
      run: (ctx) => ctx.openSharedDialog('publishToWeb'),
    },
    {
      id: 'file.email',
      menuPath: ['file', 'email'],
      labelKey: 'actionEmail',
      icon: Mail,
      order: 50,
      run: (ctx) => ctx.openSharedDialog('email'),
    },
    {
      id: 'file.download.pdf',
      menuPath: ['file', 'download', 'pdf'],
      label: 'PDF Document (.pdf)',
      icon: Download,
      order: 90,
      isEnabled: (ctx) => !ctx.blockExport,
      disabledReason: getExportDisabledReason,
      run: (ctx) => ctx.printDocument(),
    },
    {
      id: 'file.rename',
      menuPath: ['file', 'rename'],
      labelKey: 'actionRename',
      icon: Pencil,
      order: 70,
      dividerBefore: true,
      isVisible: (ctx) => Boolean(ctx.onRename),
      isEnabled: (ctx) => ctx.canEdit,
      disabledReason: getEditDisabledReason,
      run: (ctx) => ctx.onRename?.(),
    },
    {
      id: 'file.move',
      menuPath: ['file', 'move'],
      labelKey: 'actionMove',
      icon: FolderInput,
      order: 72,
      isEnabled: (ctx) => !ctx.meta.trashed && ctx.role === 'owner',
      disabledReason: (ctx) => (ctx.meta.trashed ? ctx.t('reasonTrashed') : ctx.t('reasonReadOnly')),
      run: (ctx) => ctx.openMove(),
    },
    {
      id: 'file.offline',
      menuPath: ['file', 'offline'],
      labelKey: 'actionAvailableOffline',
      icon: WifiOff,
      order: 74,
      isChecked: (ctx) => ctx.syncStatus.offlineMode,
      run: (ctx) => ctx.toggleOffline(),
    },
    {
      id: 'file.trash',
      menuPath: ['file', 'trash'],
      labelKey: 'actionMoveToTrash',
      icon: Trash2,
      order: 78,
      isEnabled: (ctx) => ctx.role === 'owner' && !ctx.meta.trashed,
      disabledReason: (ctx) => (ctx.meta.trashed ? ctx.t('reasonTrashed') : ctx.t('reasonOwnerOnly')),
      run: (ctx) => ctx.openSharedDialog('confirmDelete'),
    },
    {
      id: 'file.history.see',
      menuPath: ['file', 'history', 'see'],
      labelKey: 'actionSeeVersionHistory',
      shortcut: 'Mod+Alt+Shift+H',
      icon: History,
      order: 10,
      run: (ctx) => ctx.openHistory(),
    },
    {
      id: 'file.history.name',
      menuPath: ['file', 'history', 'name'],
      labelKey: 'actionNameCurrentVersion',
      icon: Tag,
      order: 20,
      isEnabled: (ctx) => ctx.canEdit,
      disabledReason: getEditDisabledReason,
      run: (ctx) => ctx.openSharedDialog('nameVersion'),
    },
    {
      id: 'file.details',
      menuPath: ['file', 'details'],
      labelKey: 'actionDetails',
      icon: Info,
      order: 100,
      dividerBefore: true,
      run: (ctx) => ctx.openDetails(),
    },
    {
      id: 'file.security',
      menuPath: ['file', 'security'],
      labelKey: 'actionSecurityLimitations',
      icon: ShieldCheck,
      order: 105,
      run: (ctx) => ctx.openSharedDialog('security'),
    },
    {
      id: 'file.print',
      menuPath: ['file', 'print'],
      labelKey: 'actionPrint',
      shortcut: 'Mod+P',
      icon: Printer,
      order: 120,
      dividerBefore: true,
      isEnabled: (ctx) => !ctx.blockExport,
      disabledReason: getExportDisabledReason,
      run: (ctx) => ctx.printDocument(),
    },

    // --- EDIT ---
    {
      id: 'edit.undo',
      menuPath: ['edit', 'undo'],
      labelKey: 'undo',
      shortcut: 'Mod+Z',
      icon: Undo2,
      order: 10,
      isVisible: (ctx) => Boolean(ctx.onUndo),
      isEnabled: (ctx) => ctx.canEdit,
      disabledReason: getEditDisabledReason,
      run: (ctx) => ctx.onUndo?.(),
    },
    {
      id: 'edit.redo',
      menuPath: ['edit', 'redo'],
      labelKey: 'redo',
      shortcut: 'Mod+Y',
      icon: Redo2,
      order: 20,
      isVisible: (ctx) => Boolean(ctx.onRedo),
      isEnabled: (ctx) => ctx.canEdit,
      disabledReason: getEditDisabledReason,
      run: (ctx) => ctx.onRedo?.(),
    },
    {
      id: 'edit.cut',
      menuPath: ['edit', 'cut'],
      labelKey: 'cut',
      shortcut: 'Mod+X',
      icon: Scissors,
      order: 30,
      dividerBefore: true,
      isVisible: (ctx) => Boolean(ctx.onCut),
      isEnabled: (ctx) => ctx.canEdit && ctx.hasSelection !== false,
      disabledReason: (ctx) => getEditDisabledReason(ctx) ?? (ctx.hasSelection === false ? ctx.t('reasonNoSelection') : undefined),
      run: (ctx) => ctx.onCut?.(),
    },
    {
      id: 'edit.copy',
      menuPath: ['edit', 'copy'],
      labelKey: 'copy',
      shortcut: 'Mod+C',
      icon: Copy,
      order: 40,
      isVisible: (ctx) => Boolean(ctx.onCopy),
      isEnabled: (ctx) => !ctx.blockExport && ctx.hasSelection !== false,
      disabledReason: (ctx) => getExportDisabledReason(ctx) ?? (ctx.hasSelection === false ? ctx.t('reasonNoSelection') : undefined),
      run: (ctx) => ctx.onCopy?.(),
    },
    {
      id: 'edit.paste',
      menuPath: ['edit', 'paste'],
      labelKey: 'paste',
      shortcut: 'Mod+V',
      icon: Clipboard,
      order: 50,
      isVisible: (ctx) => Boolean(ctx.onPaste),
      isEnabled: (ctx) => ctx.canEdit,
      disabledReason: getEditDisabledReason,
      run: (ctx) => ctx.onPaste?.(),
    },
    {
      id: 'edit.pastePlain',
      menuPath: ['edit', 'pastePlain'],
      labelKey: 'actionPastePlain',
      shortcut: 'Mod+Shift+V',
      icon: ClipboardType,
      order: 60,
      isVisible: (ctx) => Boolean(ctx.onPastePlain),
      isEnabled: (ctx) => ctx.canEdit,
      disabledReason: getEditDisabledReason,
      run: (ctx) => ctx.onPastePlain?.(),
    },
    {
      id: 'edit.findReplace',
      menuPath: ['edit', 'findReplace'],
      labelKey: 'findReplace',
      shortcut: 'Mod+H',
      icon: Search,
      order: 90,
      dividerBefore: true,
      isVisible: (ctx) => Boolean(ctx.onFindReplace),
      run: (ctx) => ctx.onFindReplace?.(),
    },

    // --- VIEW ---
    {
      id: 'view.comments',
      menuPath: ['view', 'comments'],
      labelKey: 'comments',
      shortcut: 'Mod+Alt+M',
      icon: MessageSquare,
      order: 40,
      dividerBefore: true,
      run: (ctx) => ctx.openComments(),
    },
    {
      id: 'view.fullscreen',
      menuPath: ['view', 'fullscreen'],
      labelKey: 'actionFullscreen',
      icon: Maximize2,
      order: 95,
      dividerBefore: true,
      run: (ctx) => ctx.toggleFullscreen(),
    },

    // --- HELP ---
    {
      id: 'help.searchMenus',
      menuPath: ['help', 'searchMenus'],
      labelKey: 'actionSearchMenus',
      shortcut: 'Alt+/',
      icon: Search,
      order: 10,
      run: (ctx) => ctx.openCommandPalette(),
    },
    {
      id: 'help.appHelp',
      menuPath: ['help', 'appHelp'],
      labelKey: 'actionAppHelp',
      icon: HelpCircle,
      order: 20,
      dividerBefore: true,
      run: (ctx) => ctx.openSharedDialog('help'),
    },
    {
      id: 'help.shortcuts',
      menuPath: ['help', 'shortcuts'],
      labelKey: 'actionKeyboardShortcuts',
      shortcut: 'Mod+/',
      icon: Keyboard,
      order: 30,
      run: (ctx) => ctx.openSharedDialog('shortcuts'),
    },
  ]);

  // Also ensure `ExternalLink` import isn't unused warning
  void ExternalLink;
}
