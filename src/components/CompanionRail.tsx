import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Lightbulb,
  CheckSquare,
  Users,
  X,
  Plus,
  Trash2,
  Pin,
  Search,
  Check,
  Share2,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { getInitials } from '../lib/userProfile';
import type { PermissionEntry, UserProfile } from '../lib/types';

export type CompanionTool = 'calendar' | 'notes' | 'tasks' | 'contacts';

interface CompanionNote {
  id: string;
  title: string;
  body: string;
  color: string;
  pinned: boolean;
  updatedAt: number;
}

interface CompanionTask {
  id: string;
  title: string;
  dueDate?: string;
  done: boolean;
  createdAt: number;
}

interface CompanionEvent {
  id: string;
  title: string;
  date: string;
  time: string;
}

interface CompanionStore {
  notes: CompanionNote[];
  tasks: CompanionTask[];
  events: CompanionEvent[];
}

const STORAGE_KEY = 'workdesk_companion_v1';

const NOTE_COLORS = ['#FFFFFF', '#FEF7E0', '#E8F0FE', '#E6F4EA', '#FCE8E6'];

function loadStore(): CompanionStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CompanionStore;
      return {
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        events: Array.isArray(parsed.events) ? parsed.events : [],
      };
    }
  } catch {
    // ignore storage errors
  }
  const today = new Date().toISOString().slice(0, 10);
  return {
    notes: [
      {
        id: 'n_welcome',
        title: 'Sprint Review',
        body: 'Demo Docs ruler, Sheets colored references & Slides transitions.',
        color: '#FEF7E0',
        pinned: true,
        updatedAt: Date.now(),
      },
    ],
    tasks: [
      {
        id: 't_export',
        title: 'Verify PDF & .xlsx export',
        dueDate: today,
        done: false,
        createdAt: Date.now(),
      },
    ],
    events: [
      {
        id: 'e_sync',
        title: 'Weekly Product Sync',
        date: today,
        time: '10:00',
      },
    ],
  };
}

interface CompanionRailProps {
  activeTool: CompanionTool | null;
  onSelectTool: (tool: CompanionTool | null) => void;
  collaborators: PermissionEntry[];
  owner: { name: string; email: string };
  currentUser: UserProfile;
  onOpenShare: () => void;
  accentColor: string;
}

export function CompanionRail({
  activeTool,
  onSelectTool,
  collaborators,
  owner,
  currentUser,
  onOpenShare,
  accentColor,
}: CompanionRailProps) {
  const { t, locale } = useI18n();
  const [store, setStore] = useState<CompanionStore>(() => loadStore());

  // Calendar inputs
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [evTime, setEvTime] = useState('14:00');

  // Note inputs
  const [noteQuery, setNoteQuery] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteColor, setNoteColor] = useState('#FEF7E0');

  // Task inputs
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // ignore storage errors
    }
  }, [store]);

  const railButtons: { key: CompanionTool; label: string; icon: typeof CalendarDays; color: string }[] = [
    { key: 'calendar', label: t('railCalendar'), icon: CalendarDays, color: '#1A73E8' },
    { key: 'notes', label: t('railNotes'), icon: Lightbulb, color: '#F9AB00' },
    { key: 'tasks', label: t('railTasks'), icon: CheckSquare, color: '#0F9D58' },
    { key: 'contacts', label: t('railContacts'), icon: Users, color: '#1A73E8' },
  ];

  const sortedNotes = useMemo(() => {
    const q = noteQuery.trim().toLowerCase();
    return store.notes
      .filter((n) => !q || n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  }, [store.notes, noteQuery]);

  const contacts = useMemo(() => {
    const map = new Map<string, { name: string; email: string; role: string }>();
    map.set(owner.email.toLowerCase(), { name: owner.name, email: owner.email, role: 'Owner' });
    map.set(currentUser.email.toLowerCase(), { name: currentUser.name, email: currentUser.email, role: 'You' });
    for (const c of collaborators) {
      map.set(c.email.toLowerCase(), { name: c.name, email: c.email, role: c.role });
    }
    return Array.from(map.values());
  }, [collaborators, owner, currentUser]);

  const monthLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date());
    } catch {
      return 'Calendar';
    }
  }, [locale]);

  const miniDays = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const offset = (firstDay + 6) % 7; // Monday start
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (number | null)[] = Array(offset).fill(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    return { cells, today: now.getDate(), ym: `${year}-${String(month + 1).padStart(2, '0')}` };
  }, []);

  const addEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    setStore((prev) => ({
      ...prev,
      events: [
        { id: `ev_${Date.now()}`, title: evTitle.trim(), date: evDate, time: evTime },
        ...prev.events,
      ].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)),
    }));
    setEvTitle('');
  };

  const addNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() && !noteBody.trim()) return;
    setStore((prev) => ({
      ...prev,
      notes: [
        {
          id: `n_${Date.now()}`,
          title: noteTitle.trim(),
          body: noteBody.trim(),
          color: noteColor,
          pinned: false,
          updatedAt: Date.now(),
        },
        ...prev.notes,
      ],
    }));
    setNoteTitle('');
    setNoteBody('');
  };

  const addTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setStore((prev) => ({
      ...prev,
      tasks: [
        {
          id: `t_${Date.now()}`,
          title: taskTitle.trim(),
          dueDate: taskDue || undefined,
          done: false,
          createdAt: Date.now(),
        },
        ...prev.tasks,
      ],
    }));
    setTaskTitle('');
    setTaskDue('');
  };

  return (
    <div className="no-print hidden md:flex h-full shrink-0">
      {/* Collapsible Companion Drawer */}
      {activeTool && (
        <aside
          aria-label={railButtons.find((b) => b.key === activeTool)?.label}
          className="w-[300px] h-full bg-white border-l border-[#E1E3E1] flex flex-col shrink-0 overflow-hidden"
        >
          <div className="h-12 px-4 border-b border-[#E8EAED] flex items-center justify-between shrink-0">
            <h2 className="font-display text-sm font-semibold text-[#1F1F1F]">
              {railButtons.find((b) => b.key === activeTool)?.label}
            </h2>
            <button
              type="button"
              onClick={() => onSelectTool(null)}
              aria-label={t('closePanel')}
              className="p-1.5 rounded-full text-[#444746] hover:bg-[#EDF2FA] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto thin-scrollbar p-3.5 space-y-4">
            {activeTool === 'calendar' && (
              <>
                <div className="bg-[#F8FAFD] border border-[#E1E3E1] rounded-xl p-3">
                  <div className="text-xs font-semibold text-[#1F1F1F] capitalize mb-2">{monthLabel}</div>
                  <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] text-[#5F6368] mb-1">
                    {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
                      <span key={i}>{d}</span>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] tabular-nums">
                    {miniDays.cells.map((day, idx) => {
                      if (!day) return <span key={idx} />;
                      const fullDate = `${miniDays.ym}-${String(day).padStart(2, '0')}`;
                      const isToday = day === miniDays.today;
                      const isSelected = fullDate === evDate;
                      const hasEvent = store.events.some((ev) => ev.date === fullDate);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setEvDate(fullDate)}
                          style={isToday ? { backgroundColor: accentColor, color: '#FFFFFF' } : undefined}
                          className={`relative h-7 rounded-full flex items-center justify-center transition-colors ${
                            isToday
                              ? 'font-semibold'
                              : isSelected
                                ? 'bg-[#D3E3FD] text-[#0B57D0] font-semibold'
                                : 'text-[#1F1F1F] hover:bg-[#EDF2FA]'
                          }`}
                        >
                          {day}
                          {hasEvent && !isToday && (
                            <span className="absolute bottom-0.5 w-1 h-1 rounded-full bg-[#1A73E8]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <form onSubmit={addEvent} className="space-y-2">
                  <input
                    type="text"
                    value={evTitle}
                    onChange={(e) => setEvTitle(e.target.value)}
                    placeholder={t('eventTitlePh')}
                    className="w-full px-3 py-2 text-xs bg-[#F8FAFD] border border-[#E1E3E1] focus:border-[#0B57D0] rounded-lg outline-none"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={evDate}
                      onChange={(e) => setEvDate(e.target.value)}
                      className="flex-1 min-w-0 px-2 py-1.5 text-[11px] bg-[#F8FAFD] border border-[#E1E3E1] rounded-lg outline-none font-mono"
                    />
                    <input
                      type="time"
                      value={evTime}
                      onChange={(e) => setEvTime(e.target.value)}
                      className="w-[82px] px-2 py-1.5 text-[11px] bg-[#F8FAFD] border border-[#E1E3E1] rounded-lg outline-none font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    style={{ backgroundColor: accentColor }}
                    className="w-full py-1.5 rounded-full text-xs font-medium text-white hover:opacity-95 inline-flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('addEvent')}</span>
                  </button>
                </form>

                <div className="space-y-2 pt-2 border-t border-[#E8EAED]">
                  {store.events.length === 0 ? (
                    <p className="text-xs text-[#5F6368] text-center py-4">{t('noEvents')}</p>
                  ) : (
                    store.events.map((ev) => (
                      <div key={ev.id} className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-[#F8FAFD] border border-[#E8EAED]">
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[#1F1F1F] truncate">{ev.title}</div>
                          <div className="text-[11px] text-[#5F6368] font-mono mt-0.5 tabular-nums">
                            {ev.date} · {ev.time}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setStore((prev) => ({
                              ...prev,
                              events: prev.events.filter((item) => item.id !== ev.id),
                            }))
                          }
                          aria-label={t('delete')}
                          className="p-1 rounded-full text-[#5F6368] hover:bg-[#FCE8E6] hover:text-[#B3261E] shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            {activeTool === 'notes' && (
              <>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#5F6368] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={noteQuery}
                    onChange={(e) => setNoteQuery(e.target.value)}
                    placeholder={t('searchNotes')}
                    className="w-full h-8 pl-8 pr-3 text-xs bg-[#F0F4F9] rounded-full outline-none focus:ring-2 focus:ring-[#0B57D0]/30"
                  />
                </div>

                <form onSubmit={addNote} className="p-3 rounded-xl border border-[#E1E3E1] space-y-2" style={{ backgroundColor: noteColor }}>
                  <input
                    type="text"
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder={t('noteTitlePh')}
                    className="w-full bg-transparent text-xs font-semibold text-[#1F1F1F] outline-none placeholder:text-[#5F6368]"
                  />
                  <textarea
                    rows={2}
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    placeholder={t('noteBodyPh')}
                    className="w-full bg-transparent text-xs text-[#3C4043] outline-none resize-none placeholder:text-[#5F6368]"
                  />
                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-1">
                      {NOTE_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setNoteColor(c)}
                          aria-label={c}
                          style={{ backgroundColor: c }}
                          className={`w-4 h-4 rounded-full border ${noteColor === c ? 'border-[#1F1F1F] scale-110' : 'border-slate-300'}`}
                        />
                      ))}
                    </div>
                    <button
                      type="submit"
                      style={{ backgroundColor: accentColor }}
                      className="px-3 py-1 rounded-full text-[11px] font-medium text-white hover:opacity-95"
                    >
                      {t('addNote')}
                    </button>
                  </div>
                </form>

                <div className="space-y-2">
                  {sortedNotes.length === 0 ? (
                    <p className="text-xs text-[#5F6368] text-center py-4">{t('noNotes')}</p>
                  ) : (
                    sortedNotes.map((n) => (
                      <div
                        key={n.id}
                        style={{ backgroundColor: n.color }}
                        className="p-3 rounded-xl border border-[#E1E3E1] space-y-1"
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="text-xs font-semibold text-[#1F1F1F] break-words min-w-0">
                            {n.title || '—'}
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setStore((prev) => ({
                                  ...prev,
                                  notes: prev.notes.map((x) => (x.id === n.id ? { ...x, pinned: !x.pinned } : x)),
                                }))
                              }
                              aria-label="Pin note"
                              className={`p-1 rounded-full hover:bg-black/5 ${n.pinned ? 'text-[#1F1F1F]' : 'text-[#5F6368]'}`}
                            >
                              <Pin className={`w-3 h-3 ${n.pinned ? 'fill-current' : ''}`} />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setStore((prev) => ({
                                  ...prev,
                                  notes: prev.notes.filter((x) => x.id !== n.id),
                                }))
                              }
                              aria-label={t('delete')}
                              className="p-1 rounded-full text-[#5F6368] hover:bg-black/5 hover:text-[#B3261E]"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        {n.body && <p className="text-xs text-[#3C4043] whitespace-pre-wrap leading-relaxed">{n.body}</p>}
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            {activeTool === 'tasks' && (
              <>
                <form onSubmit={addTask} className="space-y-2">
                  <input
                    type="text"
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder={t('taskTitlePh')}
                    className="w-full px-3 py-2 text-xs bg-[#F8FAFD] border border-[#E1E3E1] focus:border-[#0B57D0] rounded-lg outline-none"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={taskDue}
                      onChange={(e) => setTaskDue(e.target.value)}
                      className="flex-1 min-w-0 px-2 py-1.5 text-[11px] bg-[#F8FAFD] border border-[#E1E3E1] rounded-lg outline-none font-mono"
                    />
                    <button
                      type="submit"
                      style={{ backgroundColor: accentColor }}
                      className="px-3.5 py-1.5 rounded-full text-xs font-medium text-white hover:opacity-95 shrink-0"
                    >
                      {t('addTask')}
                    </button>
                  </div>
                </form>

                <div className="space-y-1.5 pt-2 border-t border-[#E8EAED]">
                  {store.tasks.length === 0 ? (
                    <p className="text-xs text-[#5F6368] text-center py-4">{t('noTasks')}</p>
                  ) : (
                    store.tasks.map((task) => (
                      <div
                        key={task.id}
                        className="flex items-start gap-2.5 p-2 rounded-lg hover:bg-[#F8FAFD] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setStore((prev) => ({
                              ...prev,
                              tasks: prev.tasks.map((x) => (x.id === task.id ? { ...x, done: !x.done } : x)),
                            }))
                          }
                          aria-label={task.title}
                          className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                            task.done
                              ? 'bg-[#137333] border-[#137333] text-white'
                              : 'border-[#747775] hover:border-[#0B57D0]'
                          }`}
                        >
                          {task.done && <Check className="w-2.5 h-2.5" />}
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className={`text-xs ${task.done ? 'line-through text-[#747775]' : 'text-[#1F1F1F]'}`}>
                            {task.title}
                          </div>
                          {task.dueDate && (
                            <div className="text-[10px] font-mono text-[#5F6368] mt-0.5 tabular-nums">{task.dueDate}</div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setStore((prev) => ({
                              ...prev,
                              tasks: prev.tasks.filter((x) => x.id !== task.id),
                            }))
                          }
                          aria-label={t('delete')}
                          className="p-1 rounded-full text-[#5F6368] hover:bg-[#FCE8E6] hover:text-[#B3261E] shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            {activeTool === 'contacts' && (
              <>
                <p className="text-xs text-[#5F6368]">{t('contactsSubtitle')}</p>
                <div className="space-y-2">
                  {contacts.map((c) => (
                    <div key={c.email} className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F8FAFD] border border-[#E8EAED]">
                      <div className="w-8 h-8 rounded-full bg-[#D3E3FD] text-[#0B57D0] text-xs font-semibold flex items-center justify-center shrink-0">
                        {getInitials(c.name)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[#1F1F1F] truncate">{c.name}</div>
                        <div className="text-[11px] text-[#5F6368] truncate">{c.email}</div>
                      </div>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onOpenShare}
                  style={{ backgroundColor: accentColor }}
                  className="w-full py-2 rounded-full text-xs font-medium text-white hover:opacity-95 inline-flex items-center justify-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{t('quickShare')}</span>
                </button>
              </>
            )}
          </div>
        </aside>
      )}

      {/* Vertical 48px Companion Icon Rail */}
      <nav
        aria-label="Workspace companion tools"
        className="w-[48px] h-full bg-[#F8FAFD] border-l border-[#E1E3E1] flex flex-col items-center py-3 gap-2 shrink-0"
      >
        {railButtons.map((btn) => {
          const Icon = btn.icon;
          const active = activeTool === btn.key;
          return (
            <button
              key={btn.key}
              type="button"
              title={btn.label}
              aria-label={btn.label}
              aria-pressed={active}
              onClick={() => onSelectTool(active ? null : btn.key)}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                active ? 'bg-[#D3E3FD] text-[#0B57D0]' : 'text-[#444746] hover:bg-[#E1E7F0]'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" style={active ? undefined : { color: btn.color }} />
            </button>
          );
        })}
      </nav>
    </div>
  );
}
