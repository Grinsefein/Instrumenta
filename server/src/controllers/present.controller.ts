import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import type { PresentQaQuestion } from '../../../src/lib/types.ts';
import { isRoleAtLeast, isValidDocId } from '../../../src/lib/security/sanitize.ts';
import type { UserRepository } from '../shared/index.ts';
import type { WorkspaceStore } from '../store.ts';
import { resolveDocRole, resolveIdentity } from '../middleware/identity.ts';

export interface PresentControllerDeps {
  store: WorkspaceStore;
  users: UserRepository;
  broadcastPresentEvent: (docId: string, event: PresentBroadcastEvent) => void;
}

export type PresentBroadcastEvent =
  | { type: 'qa:updated'; docId: string; qaOpen: boolean; focusedQuestionId: string | null; questions: PublicQaQuestion[] }
  | { type: 'qa:focus'; docId: string; focusedQuestion: PublicQaQuestion | null }
  | {
      type: 'present:state';
      docId: string;
      sessionId?: string;
      index: number;
      animStep: number;
      blackout: 'none' | 'black' | 'white';
      laser?: { active: boolean; x?: number; y?: number };
    };

export interface PublicQaQuestion {
  id: string;
  docId: string;
  author: string;
  text: string;
  votes: number;
  answered: boolean;
  pinned: boolean;
  createdAt: number;
  votedByMe?: boolean;
}

interface DocQaRoomState {
  qaOpen: boolean;
  focusedQuestionId: string | null;
  questions: PresentQaQuestion[];
  activeSessionId: string | null;
  lastState: {
    index: number;
    animStep: number;
    blackout: 'none' | 'black' | 'white';
  };
}

const MAX_QUESTIONS_PER_DOC = 200;
const qaRooms = new Map<string, DocQaRoomState>();
const submitRateBuckets = new Map<string, { count: number; resetAt: number }>();

function getOrCreateQaRoom(docId: string): DocQaRoomState {
  let room = qaRooms.get(docId);
  if (!room) {
    room = {
      qaOpen: true,
      focusedQuestionId: null,
      questions: [],
      activeSessionId: null,
      lastState: { index: 0, animStep: 0, blackout: 'none' },
    };
    qaRooms.set(docId, room);
  }
  return room;
}

function toPublicQuestions(questions: PresentQaQuestion[], voterId?: string): PublicQaQuestion[] {
  return [...questions]
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (a.answered !== b.answered) return a.answered ? 1 : -1;
      if (b.votes !== a.votes) return b.votes - a.votes;
      return b.createdAt - a.createdAt;
    })
    .map((q) => ({
      id: q.id,
      docId: q.docId,
      author: q.author,
      text: q.text,
      votes: q.votes,
      answered: q.answered,
      pinned: q.pinned,
      createdAt: q.createdAt,
      ...(voterId ? { votedByMe: (q.voterIds ?? []).includes(voterId) } : {}),
    }));
}

function sanitizeSessionId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 48) return undefined;
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) return undefined;
  return trimmed;
}

function resolveVoterKey(req: Request, users: UserRepository): string {
  const identity = resolveIdentity(req, users);
  if (identity.kind === 'authenticated' && identity.user) return `u:${identity.user.id}`;
  const rawClient = typeof req.headers['x-client-id'] === 'string' ? req.headers['x-client-id'] : '';
  const safeClient = rawClient.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  if (safeClient.length >= 6) return `c:${safeClient}`;
  return `ip:${crypto.createHash('sha256').update(String(req.ip || 'anon')).digest('hex').slice(0, 16)}`;
}

function checkSubmitRateLimit(ip: string): boolean {
  const now = Date.now();
  if (submitRateBuckets.size > 2000) {
    for (const [k, v] of submitRateBuckets) {
      if (now >= v.resetAt) submitRateBuckets.delete(k);
    }
  }
  const bucket = submitRateBuckets.get(ip);
  if (!bucket || now >= bucket.resetAt) {
    submitRateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= 15) return false;
  bucket.count += 1;
  return true;
}

export function getPresentSnapshot(docId: string) {
  const room = getOrCreateQaRoom(docId);
  const questions = toPublicQuestions(room.questions);
  const focusedQuestion = room.focusedQuestionId
    ? questions.find((q) => q.id === room.focusedQuestionId) ?? null
    : null;
  return {
    qaOpen: room.qaOpen,
    focusedQuestionId: room.focusedQuestionId,
    focusedQuestion,
    questions,
    activeSessionId: room.activeSessionId,
    lastState: room.lastState,
  };
}

export function updatePresentCastState(
  docId: string,
  patch: { index: number; animStep: number; blackout: 'none' | 'black' | 'white'; sessionId?: string },
): void {
  const room = getOrCreateQaRoom(docId);
  room.lastState = {
    index: Math.max(0, Math.floor(patch.index)),
    animStep: Math.max(0, Math.floor(patch.animStep)),
    blackout: patch.blackout === 'black' || patch.blackout === 'white' ? patch.blackout : 'none',
  };
  if (patch.sessionId) {
    room.activeSessionId = sanitizeSessionId(patch.sessionId) ?? room.activeSessionId;
  }
}

export function registerPresentRoutes(app: Express, deps: PresentControllerDeps): void {
  const { store, users, broadcastPresentEvent } = deps;

  function verifySlideExists(req: Request, res: Response, docId: string) {
    if (!isValidDocId(docId)) {
      res.status(400).json({ error: 'Invalid presentation id' });
      return null;
    }
    const meta = store.getDocMeta(docId);
    if (!meta || meta.kind !== 'slide') {
      res.status(404).json({ error: 'Presentation not found' });
      return null;
    }
    return meta;
  }

  function requirePresenterRole(req: Request, res: Response, docId: string): boolean {
    const identity = resolveIdentity(req, users);
    const role = resolveDocRole(store, users, docId, identity);
    if (!isRoleAtLeast(role, 'editor')) {
      res.status(403).json({ error: 'Presenter permissions required' });
      return false;
    }
    return true;
  }

  // Public lightweight Q&A & session info (does not expose slide contents or speaker notes)
  app.get('/api/present/:id/qa', (req, res) => {
    const docId = req.params.id;
    const meta = verifySlideExists(req, res, docId);
    if (!meta) return;
    const room = getOrCreateQaRoom(docId);
    const voterKey = resolveVoterKey(req, users);
    const questions = toPublicQuestions(room.questions, voterKey);
    const focusedQuestion = room.focusedQuestionId
      ? questions.find((q) => q.id === room.focusedQuestionId) ?? null
      : null;

    res.json({
      docId: meta.id,
      title: meta.title,
      qaOpen: room.qaOpen,
      activeSessionId: room.activeSessionId,
      focusedQuestionId: room.focusedQuestionId,
      focusedQuestion,
      questions,
    });
  });

  // Audience submits a new question
  app.post('/api/present/:id/qa', (req, res) => {
    const docId = req.params.id;
    const meta = verifySlideExists(req, res, docId);
    if (!meta) return;
    const room = getOrCreateQaRoom(docId);
    if (!room.qaOpen) {
      res.status(403).json({ error: 'Audience Q&A is currently closed' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkSubmitRateLimit(clientIp)) {
      res.status(429).json({ error: 'Too many questions submitted. Please wait a moment.' });
      return;
    }
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!rawText || rawText.length > 500) {
      res.status(400).json({ error: 'Question must be between 1 and 500 characters' });
      return;
    }
    const rawAuthor = typeof req.body?.author === 'string' ? req.body.author.trim() : '';
    const author = rawAuthor.slice(0, 60) || 'Anonymous';
    const sessionId = sanitizeSessionId(req.body?.sessionId);
    const voterKey = resolveVoterKey(req, users);

    if (room.questions.length >= MAX_QUESTIONS_PER_DOC) {
      res.status(429).json({ error: 'Question queue is full for this presentation' });
      return;
    }

    const created: PresentQaQuestion = {
      id: `q_${crypto.randomBytes(6).toString('hex')}`,
      docId,
      ...(sessionId ? { sessionId } : {}),
      author,
      text: rawText,
      votes: 1,
      voterIds: [voterKey],
      answered: false,
      pinned: false,
      createdAt: Date.now(),
    };
    room.questions.push(created);

    broadcastPresentEvent(docId, {
      type: 'qa:updated',
      docId,
      qaOpen: room.qaOpen,
      focusedQuestionId: room.focusedQuestionId,
      questions: toPublicQuestions(room.questions),
    });

    res.status(201).json({
      question: {
        id: created.id,
        docId: created.docId,
        author: created.author,
        text: created.text,
        votes: created.votes,
        answered: created.answered,
        pinned: created.pinned,
        createdAt: created.createdAt,
        votedByMe: true,
      },
    });
  });

  // Audience toggles upvote on a question
  app.post('/api/present/:id/qa/:qId/vote', (req, res) => {
    const docId = req.params.id;
    const meta = verifySlideExists(req, res, docId);
    if (!meta) return;
    const room = getOrCreateQaRoom(docId);
    const q = room.questions.find((item) => item.id === req.params.qId);
    if (!q) {
      res.status(404).json({ error: 'Question not found' });
      return;
    }
    const voterKey = resolveVoterKey(req, users);
    const voters = q.voterIds ?? [];
    const idx = voters.indexOf(voterKey);
    if (idx >= 0) {
      voters.splice(idx, 1);
    } else {
      voters.push(voterKey);
    }
    q.voterIds = voters;
    q.votes = voters.length;

    broadcastPresentEvent(docId, {
      type: 'qa:updated',
      docId,
      qaOpen: room.qaOpen,
      focusedQuestionId: room.focusedQuestionId,
      questions: toPublicQuestions(room.questions),
    });

    res.json({ id: q.id, votes: q.votes, votedByMe: idx < 0 });
  });

  // Presenter opens/closes Q&A or updates casting session ID
  app.post('/api/present/:id/qa/settings', (req, res) => {
    const docId = req.params.id;
    const meta = verifySlideExists(req, res, docId);
    if (!meta) return;
    if (!requirePresenterRole(req, res, docId)) return;
    const room = getOrCreateQaRoom(docId);
    if (typeof req.body?.qaOpen === 'boolean') {
      room.qaOpen = req.body.qaOpen;
    }
    if (req.body?.activeSessionId === null) {
      room.activeSessionId = null;
    } else if (req.body?.activeSessionId !== undefined) {
      const sid = sanitizeSessionId(req.body.activeSessionId);
      if (!sid) {
        res.status(400).json({ error: 'Invalid session ID' });
        return;
      }
      room.activeSessionId = sid;
    }
    if (req.body?.focusedQuestionId === null) {
      room.focusedQuestionId = null;
    } else if (typeof req.body?.focusedQuestionId === 'string') {
      const exists = room.questions.some((q) => q.id === req.body.focusedQuestionId);
      room.focusedQuestionId = exists ? req.body.focusedQuestionId : null;
    }

    const questions = toPublicQuestions(room.questions);
    const focusedQuestion = room.focusedQuestionId
      ? questions.find((q) => q.id === room.focusedQuestionId) ?? null
      : null;

    broadcastPresentEvent(docId, {
      type: 'qa:updated',
      docId,
      qaOpen: room.qaOpen,
      focusedQuestionId: room.focusedQuestionId,
      questions,
    });
    broadcastPresentEvent(docId, {
      type: 'qa:focus',
      docId,
      focusedQuestion,
    });

    res.json({
      qaOpen: room.qaOpen,
      activeSessionId: room.activeSessionId,
      focusedQuestionId: room.focusedQuestionId,
      focusedQuestion,
    });
  });

  // Presenter marks question answered/pinned
  app.patch('/api/present/:id/qa/:qId', (req, res) => {
    const docId = req.params.id;
    const meta = verifySlideExists(req, res, docId);
    if (!meta) return;
    if (!requirePresenterRole(req, res, docId)) return;
    const room = getOrCreateQaRoom(docId);
    const q = room.questions.find((item) => item.id === req.params.qId);
    if (!q) {
      res.status(404).json({ error: 'Question not found' });
      return;
    }
    if (typeof req.body?.answered === 'boolean') q.answered = req.body.answered;
    if (typeof req.body?.pinned === 'boolean') q.pinned = req.body.pinned;
    if (q.answered && room.focusedQuestionId === q.id) {
      room.focusedQuestionId = null;
    }

    const questions = toPublicQuestions(room.questions);
    broadcastPresentEvent(docId, {
      type: 'qa:updated',
      docId,
      qaOpen: room.qaOpen,
      focusedQuestionId: room.focusedQuestionId,
      questions,
    });
    res.json({ ok: true, question: q });
  });

  // Presenter deletes question
  app.delete('/api/present/:id/qa/:qId', (req, res) => {
    const docId = req.params.id;
    const meta = verifySlideExists(req, res, docId);
    if (!meta) return;
    if (!requirePresenterRole(req, res, docId)) return;
    const room = getOrCreateQaRoom(docId);
    const before = room.questions.length;
    room.questions = room.questions.filter((item) => item.id !== req.params.qId);
    if (room.questions.length === before) {
      res.status(404).json({ error: 'Question not found' });
      return;
    }
    if (room.focusedQuestionId === req.params.qId) {
      room.focusedQuestionId = null;
      broadcastPresentEvent(docId, { type: 'qa:focus', docId, focusedQuestion: null });
    }
    broadcastPresentEvent(docId, {
      type: 'qa:updated',
      docId,
      qaOpen: room.qaOpen,
      focusedQuestionId: room.focusedQuestionId,
      questions: toPublicQuestions(room.questions),
    });
    res.json({ ok: true });
  });
}
