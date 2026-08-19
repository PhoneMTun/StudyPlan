import { useMemo } from 'react';
import { useBundle } from '../hooks/useBundle';
import { useTheme } from '../hooks/useTheme';
import { useToast } from './Toast';

export default function Sidebar({ activeSection, onSelectSection, search, searchMode = 'question', onSearchChange }) {
  const { sections, progress } = useBundle();
  const { toggleTheme } = useTheme();
  const toast = useToast();

  const progressFor = (id) => progress[id] || { status: 'not-started', starred: false };

  const { percent, confidentCount, learningCount, totalCount } = useMemo(() => {
    const all = sections.flatMap((s) => s.questions);
    const c = all.filter((q) => progressFor(q.id).status === 'confident').length;
    const l = all.filter((q) => progressFor(q.id).status === 'learning').length;
    return { percent: all.length ? Math.round((c / all.length) * 100) : 0, confidentCount: c, learningCount: l, totalCount: all.length };
  }, [sections, progress]);

  const groups = useMemo(() => {
    const result = [];
    let currentSource = null;
    for (const section of sections) {
      if (section.source !== currentSource) {
        currentSource = section.source;
        result.push({ type: 'label', text: section.source });
      }
      const confident = section.questions.filter((q) => progressFor(q.id).status === 'confident').length;
      result.push({ type: 'item', section, confident, total: section.questions.length });
    }
    return result;
  }, [sections, progress]);

  const handleExport = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      progress,
      answers: Object.fromEntries(sections.map((s) => [s.id, Object.fromEntries(s.questions.map((q) => [q.id, q.answer || '']))])),
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `study-plan-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast('Backup downloaded');
  };

  return (
    <aside className="sticky top-0 h-screen flex flex-col gap-3.5 py-[18px] px-3.5 bg-panel border-r border-border max-md:static max-md:h-auto">
      <div className="flex items-center justify-between gap-2">
        <a
          href="https://interview-study-plan.vercel.app/"
          className="flex items-center gap-2 min-w-0 no-underline text-inherit"
          title="Go to start"
        >
          <img src="/favicon-32.png?v=4" alt="" width="22" height="22" className="rounded-[6px] shrink-0" />
          <h1 className="m-0 text-[17px] font-semibold tracking-tight truncate">Study Plan</h1>
        </a>
        <button
          onClick={toggleTheme}
          className="w-[30px] h-[30px] rounded-lg border border-border bg-panel-2 text-text-dim text-sm cursor-pointer hover:border-border-strong hover:text-text"
          title="Toggle theme"
        >
          ◐
        </button>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="h-1.5 bg-panel-2 rounded-full overflow-hidden">
          <span className="block h-full bg-accent transition-[width] duration-300 ease-out" style={{ width: `${percent}%` }} />
        </div>
        <p className="m-0 text-xs text-text-dim tabular-nums">
          {confidentCount} of {totalCount} confident · {learningCount} learning · {percent}%
        </p>
      </div>

      <input
        type="search"
        data-search-input="true"
        placeholder={searchMode === 'tag' ? 'Search tags — JDBC, 事务…' : 'Search questions — titles, ids…'}
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
        aria-keyshortcuts="/ \\"
        className={`w-full py-2 px-2.5 border rounded-lg bg-bg text-text text-[13px] focus:outline-2 focus:outline-accent-soft focus:border-accent ${
          searchMode === 'tag' ? 'border-accent' : 'border-border'
        }`}
      />
      <p className="m-0 -mt-2 text-[11px] text-text-faint">
        <kbd className="font-mono">/</kbd> questions · <kbd className="font-mono">\</kbd> tags · <kbd className="font-mono">↑↓</kbd> · <kbd className="font-mono">Enter</kbd> · <kbd className="font-mono">Esc</kbd>
      </p>

      <nav className="flex-1 overflow-y-auto flex flex-col gap-0.5 -mx-1 px-1 max-md:max-h-[220px]">
        {groups.map((item, i) =>
          item.type === 'label' ? (
            <p key={`label-${i}`} className="text-[10.5px] uppercase tracking-wider text-text-faint px-2 pt-3 pb-1">
              {item.text}
            </p>
          ) : (
            <button
              key={item.section.id}
              onClick={() => onSelectSection(item.section.id)}
              className={`grid grid-cols-[1fr_auto] items-center gap-2 w-full py-[7px] px-[9px] border-0 rounded-lg text-left cursor-pointer text-[13.5px] font-normal ${
                item.section.id === activeSection
                  ? 'bg-accent-soft text-accent font-semibold'
                  : 'bg-transparent text-text-dim hover:bg-panel-2 hover:text-text'
              }`}
            >
              <span>{item.section.title}</span>
              <span className={`text-[11px] tabular-nums ${
                item.section.id === activeSection ? 'text-accent' :
                item.confident === item.total && item.confident > 0 ? 'text-ok' : 'text-text-faint'
              }`}>
                {item.confident}/{item.total}
              </span>
            </button>
          )
        )}
      </nav>

      <div className="flex gap-1.5">
        <button onClick={handleExport} className="flex-1 text-xs py-1.5 px-2 rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong">
          Export backup
        </button>
      </div>
    </aside>
  );
}
