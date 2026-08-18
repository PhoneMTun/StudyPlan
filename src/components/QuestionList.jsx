import { useMemo } from 'react';
import { useBundle } from '../hooks/useBundle';
import QuestionCard from './QuestionCard';

function matchesSearch(q, needle, progress, notes) {
  const p = progress[q.id] || { status: 'not-started', starred: false };
  const note = notes[q.id] || '';
  const haystack = [q.q, ...(q.sub || []), q.answer || '', note].join('\n').toLowerCase();
  return haystack.includes(needle);
}

function matchesFilter(q, filter, progress) {
  const p = progress[q.id] || { status: 'not-started', starred: false };
  switch (filter) {
    case 'starred': return p.starred;
    case 'priority': return q.priority;
    case 'not-started': return p.status === 'not-started';
    case 'learning': return p.status === 'learning';
    case 'confident': return p.status === 'confident';
    default: return true;
  }
}

export default function QuestionList({
  activeSection,
  filter,
  search,
  openSet,
  onToggle,
  onRequestAuth,
  onNavigateToQuestion,
}) {
  const { sections, progress, notes } = useBundle();
  const isGlobalSearch = Boolean(search.trim());

  const section = sections.find((s) => s.id === activeSection);

  const globalResults = useMemo(() => {
    if (!isGlobalSearch) return [];
    const needle = search.toLowerCase().trim();
    const groups = [];
    for (const sec of sections) {
      const matches = sec.questions.filter((q) => matchesFilter(q, filter, progress) && matchesSearch(q, needle, progress, notes));
      if (matches.length > 0) {
        groups.push({ section: sec, questions: matches });
      }
    }
    return groups;
  }, [sections, filter, search, progress, notes, isGlobalSearch]);

  const questions = useMemo(() => {
    if (!section || isGlobalSearch) return [];
    return section.questions.filter((q) => {
      if (!matchesFilter(q, filter, progress)) return false;
      if (search) {
        const needle = search.toLowerCase();
        if (!matchesSearch(q, needle, progress, notes)) return false;
      }
      return true;
    });
  }, [section, filter, search, progress, notes, isGlobalSearch]);

  if (isGlobalSearch) {
    const totalMatches = globalResults.reduce((n, g) => n + g.questions.length, 0);
    return (
      <>
        <p className="m-0 text-xs text-text-faint tabular-nums pb-2">
          {totalMatches} result{totalMatches === 1 ? '' : 's'} across all sections
        </p>
        <div className="flex flex-col gap-4">
          {totalMatches === 0 && (
            <p className="text-center text-text-faint py-12 text-sm">Nothing matches that search.</p>
          )}
          {globalResults.map(({ section: sec, questions: qs }) => (
            <div key={sec.id}>
              <p className="text-[11px] uppercase tracking-wider text-text-faint font-bold mt-2 mb-1.5 first:mt-0">
                {sec.title}
              </p>
              <div className="flex flex-col gap-1">
                {qs.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onNavigateToQuestion(sec.id, q.id)}
                    className="text-left py-2 px-2.5 border border-border rounded-lg bg-panel text-[13.5px] text-text-dim cursor-pointer hover:bg-panel-2 hover:text-text hover:border-border-strong"
                  >
                    {q.q}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </>
    );
  }

  const resultText = section
    ? questions.length === section.questions.length
      ? `${section.questions.length} questions`
      : `${questions.length} of ${section.questions.length} questions`
    : '';

  if (!section) return null;

  let currentGroup = null;

  return (
    <>
      <p className="m-0 text-xs text-text-faint tabular-nums pb-2">{resultText}</p>
      <div className="flex flex-col gap-2">
        {questions.length === 0 && (
          <p className="text-center text-text-faint py-12 text-sm">Nothing matches that filter.</p>
        )}
        {questions.map((q, i) => {
          const groupHeader = q.group && q.group !== currentGroup ? q.group : null;
          if (q.group) currentGroup = q.group;
          return (
            <div key={q.id}>
              {groupHeader && (
                <p className="text-[11px] uppercase tracking-wider text-text-faint font-bold mt-5 mb-1 first:mt-0">
                  {groupHeader}
                </p>
              )}
              <QuestionCard
                section={section}
                question={q}
                index={i}
                isOpen={openSet.has(`${section.id}/${q.id}`)}
                onToggle={() => onToggle(`${section.id}/${q.id}`)}
                onRequestAuth={onRequestAuth}
              />
            </div>
          );
        })}
      </div>
    </>
  );
}
