import { useMemo, useState } from 'react';
import { Copy, FileText, Pencil, Plus, Trash2 } from 'lucide-react';

export interface DocTabMeta {
  id: string;
  title: string;
  parentId: string | null;
}

interface DocTabsSidebarProps {
  tabs: DocTabMeta[];
  activeId: string | null;
  canManage: boolean;
  onSwitch: (id: string) => void;
  onAdd: (parentId: string | null) => void;
  onRename: (id: string, title: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}

export function DocTabsSidebar({
  tabs,
  activeId,
  canManage,
  onSwitch,
  onAdd,
  onRename,
  onDuplicate,
  onDelete,
}: DocTabsSidebarProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const flat = useMemo(() => {
    const result: { tab: DocTabMeta; depth: number }[] = [];
    const byParent = new Map<string | null, DocTabMeta[]>();
    for (const tab of tabs) {
      const parent = tab.parentId && tabs.some((t) => t.id === tab.parentId) ? tab.parentId : null;
      const list = byParent.get(parent) ?? [];
      list.push(tab);
      byParent.set(parent, list);
    }
    const visited = new Set<string>();
    const walk = (parentId: string | null, depth: number) => {
      for (const tab of byParent.get(parentId) ?? []) {
        if (visited.has(tab.id)) continue;
        visited.add(tab.id);
        result.push({ tab, depth });
        walk(tab.id, depth + 1);
      }
    };
    walk(null, 0);
    // Any orphans not reached (cycle in parent links) still render flat.
    for (const tab of tabs) {
      if (!visited.has(tab.id)) result.push({ tab, depth: 0 });
    }
    return result;
  }, [tabs]);

  const commitRename = (id: string) => {
    const title = renameDraft.trim();
    if (title) onRename(id, title.slice(0, 120));
    setRenamingId(null);
  };

  return (
    <div className="shrink-0 border-b border-[#E1E3E1] bg-[#F8FAFD]" data-testid="docs-tabs-sidebar">
      <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[#5F6368]">Document tabs</span>
        {canManage && (
          <button
            type="button"
            onClick={() => onAdd(null)}
            data-testid="docs-tab-add"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0B57D0] hover:bg-[#D3E3FD]/60 rounded-full px-2 py-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add tab</span>
          </button>
        )}
      </div>

      <div className="px-2 pb-2 space-y-0.5 max-h-52 overflow-y-auto thin-scrollbar">
        {flat.length === 0 && (
          <p className="px-2 py-1 text-[11px] text-[#80868B]">No tabs yet.</p>
        )}
        {flat.map(({ tab, depth }) => {
          const isActive = tab.id === activeId;
          const isConfirming = confirmDeleteId === tab.id;
          return (
            <div
              key={tab.id}
              data-testid="docs-tab-item"
              data-tab-id={tab.id}
              style={{ paddingLeft: `${depth * 14}px` }}
              className={`group flex items-center gap-1 rounded-lg pr-1 ${
                isActive ? 'bg-[#D3E3FD] text-[#0842A0]' : 'text-[#444746] hover:bg-[#EBF1FA]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSwitch(tab.id)}
                aria-current={isActive ? 'true' : undefined}
                className="flex items-center gap-1.5 flex-1 min-w-0 text-left px-2 py-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span className={`truncate text-[12.5px] ${isActive ? 'font-semibold' : 'font-medium'}`}>{tab.title}</span>
              </button>

              {isConfirming ? (
                <span className="flex items-center gap-1 shrink-0 pr-1">
                  <span className="text-[11px] text-[#B3261E] font-medium">Delete?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteId(null);
                      onDelete(tab.id);
                    }}
                    className="text-[11px] font-semibold text-[#B3261E] hover:underline cursor-pointer"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="text-[11px] font-medium text-[#5F6368] hover:underline cursor-pointer"
                  >
                    No
                  </button>
                </span>
              ) : (
                canManage && (
                  <span className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      title="Add subtab"
                      aria-label={`Add subtab to ${tab.title}`}
                      onClick={() => onAdd(tab.id)}
                      className="p-1 rounded hover:bg-[#D3E3FD]/70 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Duplicate tab"
                      aria-label={`Duplicate ${tab.title}`}
                      onClick={() => onDuplicate(tab.id)}
                      className="p-1 rounded hover:bg-[#D3E3FD]/70 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Rename tab"
                      aria-label={`Rename ${tab.title}`}
                      onClick={() => {
                        setRenamingId(tab.id);
                        setRenameDraft(tab.title);
                      }}
                      className="p-1 rounded hover:bg-[#D3E3FD]/70 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {tabs.length > 1 && (
                      <button
                        type="button"
                        title="Delete tab"
                        aria-label={`Delete ${tab.title}`}
                        onClick={() => setConfirmDeleteId(tab.id)}
                        className="p-1 rounded hover:bg-[#FCE8E6] text-[#B3261E] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </span>
                )
              )}
            </div>
          );
        })}
      </div>

      {renamingId && (
        <form
          className="px-3 pb-2.5 flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            commitRename(renamingId);
          }}
        >
          <input
            autoFocus
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            onBlur={() => commitRename(renamingId)}
            placeholder="Tab name"
            aria-label="Tab name"
            className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-[#0B57D0] bg-white text-xs outline-none"
          />
          <button type="submit" className="text-[11px] font-semibold text-[#0B57D0] hover:underline cursor-pointer shrink-0">
            Save
          </button>
        </form>
      )}
    </div>
  );
}
