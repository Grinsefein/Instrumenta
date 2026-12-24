import { createSchemaSnapshot } from '../../../src/lib/forms/engine.ts';
import type { FormDefinition, FormResponse } from '../../../src/lib/forms/types.ts';
import type { DocKind, DocMeta, PermissionEntry } from '../../../src/lib/types.ts';

export const DEMO_SEED_VERSION = 1;

export interface DemoSeedContext {
  createDoc: (input: {
    id?: string;
    kind: DocKind;
    title: string;
    ownerName: string;
    ownerEmail: string;
    templateId?: string;
    starred?: boolean;
    isPublicDemo?: boolean;
    sharedWith?: PermissionEntry[];
  }) => DocMeta;
  createCommentThread: (input: {
    docId: string;
    anchorText: string;
    authorName: string;
    authorEmail: string;
    authorColor: string;
    body: string;
  }) => unknown;
  getFormDefinition: (docId: string) => FormDefinition | null;
  addFormResponse: (docId: string, response: FormResponse) => unknown;
  flushToDisk: () => void;
}

export function shouldSeedDemoWorkspace(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = env.WORKDESK_SEED_ON_BOOT?.trim().toLowerCase();
  if (!raw) return true;
  if (raw === 'false' || raw === '0' || raw === 'no' || raw === 'off') return false;
  return true;
}

export function seedDemoWorkspace(ctx: DemoSeedContext): void {
  const brief = ctx.createDoc({
    id: 'q4-architecture-brief',
    kind: 'doc',
    title: 'Q4 Platform Architecture Brief',
    ownerName: 'Paul Rheinert',
    ownerEmail: 'paul@workdesk.app',
    templateId: 'doc-brief',
    starred: true,
    isPublicDemo: true,
  });
  ctx.createCommentThread({
    docId: brief.id,
    anchorText: 'Unify document editing, formula spreadsheets, and presentation canvases',
    authorName: 'Maya Chen',
    authorEmail: 'maya@workdesk.app',
    authorColor: '#0F9D58',
    body: 'Confirming we want the shared editor chrome across all three tools, including version history.',
  });

  ctx.createDoc({
    id: 'q4-quarterly-budget',
    kind: 'sheet',
    title: 'Q4 Budget & Variance',
    ownerName: 'Paul Rheinert',
    ownerEmail: 'paul@workdesk.app',
    templateId: 'sheet-budget',
    starred: true,
    isPublicDemo: true,
  });

  ctx.createDoc({
    id: 'workdesk-overview-deck',
    kind: 'slide',
    title: 'Workdesk Architecture Deck',
    ownerName: 'Paul Rheinert',
    ownerEmail: 'paul@workdesk.app',
    templateId: 'slide-pitch',
    starred: false,
    isPublicDemo: true,
  });

  ctx.createDoc({
    id: 'weekly-product-sync',
    kind: 'doc',
    title: 'Weekly Product Sync Notes',
    ownerName: 'Maya Chen',
    ownerEmail: 'maya@workdesk.app',
    templateId: 'doc-notes',
    starred: false,
    isPublicDemo: true,
    sharedWith: [
      { email: 'paul@workdesk.app', name: 'Paul Rheinert', role: 'editor', addedAt: Date.now() - 86400000 },
    ],
  });

  ctx.createDoc({
    id: 'sales-pipeline-tracker',
    kind: 'sheet',
    title: 'Enterprise Pipeline Tracker',
    ownerName: 'Devon Brooks',
    ownerEmail: 'devon@workdesk.app',
    templateId: 'sheet-sales',
    starred: false,
    isPublicDemo: true,
    sharedWith: [
      { email: 'paul@workdesk.app', name: 'Paul Rheinert', role: 'editor', addedAt: Date.now() - 172800000 },
    ],
  });

  const feedbackForm = ctx.createDoc({
    id: 'product-feedback-survey',
    kind: 'form',
    title: 'Product Feedback Survey',
    ownerName: 'Paul Rheinert',
    ownerEmail: 'paul@workdesk.app',
    templateId: 'form-feedback',
    starred: true,
    isPublicDemo: true,
  });
  const feedbackDef = ctx.getFormDefinition(feedbackForm.id);
  if (feedbackDef) {
    ctx.addFormResponse(feedbackForm.id, {
      id: 'resp_seed_1',
      formId: feedbackForm.id,
      submittedAt: Date.now() - 3600000 * 5,
      schemaVersion: feedbackDef.schemaVersion,
      schemaSnapshot: createSchemaSnapshot(feedbackDef),
      answers: {
        q_nps: '5',
        q_grid: { Docs: 'Great', Sheets: 'Great', Slides: 'Good', Forms: 'Great' },
        q_features: { Editing: ['Desktop', 'Mobile'], Sharing: ['Desktop'], Exporting: ['Desktop'] },
        q_improve: 'Keep adding fast keyboard shortcuts across the suite.',
      },
    });
    ctx.addFormResponse(feedbackForm.id, {
      id: 'resp_seed_2',
      formId: feedbackForm.id,
      submittedAt: Date.now() - 3600000 * 2,
      schemaVersion: feedbackDef.schemaVersion,
      schemaSnapshot: createSchemaSnapshot(feedbackDef),
      answers: {
        q_nps: '4',
        q_grid: { Docs: 'Good', Sheets: 'Great', Slides: 'Good', Forms: 'Good' },
        q_features: { Editing: ['Desktop'], Sharing: ['Desktop', 'Mobile'] },
        q_improve: 'Live Sheets syncing for form responses is super helpful.',
      },
    });
  }

  ctx.flushToDisk();
}
