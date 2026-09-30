import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useBundle } from '../hooks/useBundle';
import { indexQuestion, matchIndexed, matchTags, tokenize, highlightSegments } from '../lib/search';
import { isEditableTarget } from '../lib/keyboard';
import QuestionCard from './QuestionCard';
import IntroPanel from './IntroPanel';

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

function HighlightedText({ text, tokens }) {
  const parts = highlightSegments(text, tokens);
  return (
    <>
      {parts.map((part, i) =>
        part.hit ? (
          <mark key={i} className="bg-accent text-white font-semibold rounded-[3px] px-0.5">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        )
      )}
    </>
  );
}

function KeywordChips({ keywords, tokens }) {
  if (!keywords?.length) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {keywords.slice(0, 6).map((kw) => (
        <span
          key={kw}
          className="text-[10px] leading-none py-1 px-1.5 rounded-full bg-accent-soft text-accent font-semibold"
        >
          <HighlightedText text={kw} tokens={tokens} />
        </span>
      ))}
    </span>
  );
}

function scrollCursorIntoView(selector) {
  const node = document.querySelector(selector);
  node?.scrollIntoView({ block: 'nearest' });
}

export default function QuestionList({
  activeSection,
  filter,
  search,
  searchMode = 'question',
  openSet,
  onToggle,
  onAdvance,
  onRequestAuth,
  onNavigateToQuestion,
  onClearSearch,
}) {
  const { sections, progress, notes } = useBundle();
  const tokens = useMemo(() => tokenize(search), [search]);
  const isGlobalSearch = tokens.length > 0;
  const [cursor, setCursor] = useState(0);

  const section = sections.find((s) => s.id === activeSection);
  const index = useMemo(
    () => sections.flatMap((sec) => sec.questions.map((q) => indexQuestion(sec, q))),
    [sections],
  );

  const globalResults = useMemo(() => {
    if (!isGlobalSearch) return [];
    const hits = [];
    for (const entry of index) {
      if (!matchesFilter(entry.question, filter, progress)) continue;
      const result = searchMode === 'tag'
        ? matchTags(entry, tokens)
        : matchIndexed(entry, tokens, notes[entry.question.id]);
      if (!result.matched) continue;
      hits.push({
        section: entry.section,
        question: entry.question,
        matchedKeywords: result.matchedKeywords || [],
        matchedTags: result.matchedTags || result.matchedKeywords || [],
        score: result.score,
      });
    }
    hits.sort((a, b) => b.score - a.score);
    const groups = [];
    const bySection = new Map();
    for (const hit of hits) {
      let group = bySection.get(hit.section.id);
      if (!group) {
        group = { section: hit.section, questions: [] };
        bySection.set(hit.section.id, group);
        groups.push(group);
      }
      group.questions.push({
        question: hit.question,
        matchedKeywords: hit.matchedKeywords,
        matchedTags: hit.matchedTags,
      });
    }
    return groups;
  }, [index, filter, tokens, progress, notes, isGlobalSearch, searchMode]);

  const flatHits = useMemo(
    () => globalResults.flatMap((g) => g.questions.map((item) => ({
      sectionId: g.section.id,
      questionId: item.question.id,
      matchedKeywords: item.matchedKeywords,
      question: item.question,
    }))),
    [globalResults],
  );

  const questions = useMemo(() => {
    if (!section || isGlobalSearch) return [];
    return section.questions.filter((q) => matchesFilter(q, filter, progress));
  }, [section, filter, progress, isGlobalSearch]);

  const questionsRef = useRef(questions);
  questionsRef.current = questions;
  const pendingScrollKey = useRef(null);

  useLayoutEffect(() => {
    const key = pendingScrollKey.current;
    if (!key) return;
    pendingScrollKey.current = null;
    document.querySelector(`[data-question-key="${key}"]`)?.scrollIntoView({
      block: 'start',
      behavior: 'auto',
    });
  });

  const itemCount = isGlobalSearch ? flatHits.length : questions.length;

  useEffect(() => {
    if (isGlobalSearch) {
      setCursor(0);
      return;
    }
    const openKey = [...openSet][0];
    if (openKey && section) {
      const idx = questions.findIndex((q) => `${section.id}/${q.id}` === openKey);
      setCursor(idx >= 0 ? idx : 0);
      return;
    }
    setCursor(0);
  }, [search, filter, activeSection, isGlobalSearch]);

  useEffect(() => {
    if (itemCount === 0) return;
    setCursor((prev) => Math.min(prev, itemCount - 1));
  }, [itemCount]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (itemCount === 0) return;

      const inSearch = Boolean(e.target?.closest?.('[data-search-input]'));
      const typing = isEditableTarget(e.target);
      if (typing && !inSearch) return;

      const move = (delta) => {
        e.preventDefault();
        setCursor((prev) => {
          let next = prev + delta;
          if (next < 0) next = itemCount - 1;
          if (next >= itemCount) next = 0;
          const index = next;
          requestAnimationFrame(() => {
            if (isGlobalSearch) {
              scrollCursorIntoView(`[data-search-hit="${index}"]`);
              return;
            }
            const q = questionsRef.current[index];
            if (activeSection && q) {
              scrollCursorIntoView(`[data-question-key="${activeSection}/${q.id}"]`);
            }
          });
          return next;
        });
      };

      if (e.key === 'ArrowDown' || (!inSearch && e.key === 'j')) {
        move(1);
        return;
      }
      if (e.key === 'ArrowUp' || (!inSearch && e.key === 'k')) {
        move(-1);
        return;
      }
      if (e.key === 'Enter' && (inSearch || !typing)) {
        e.preventDefault();
        if (isGlobalSearch) {
          const hit = flatHits[cursor];
          if (hit) onNavigateToQuestion(hit.sectionId, hit.questionId);
        } else if (section && questions[cursor]) {
          onToggle(`${section.id}/${questions[cursor].id}`);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [itemCount, cursor, isGlobalSearch, flatHits, questions, section, onNavigateToQuestion, onToggle]);

  if (isGlobalSearch) {
    const totalMatches = flatHits.length;
    return (
      <>
        <p className="m-0 text-xs text-text-faint tabular-nums pb-2 flex items-center gap-2 flex-wrap">
          <span>
            {totalMatches} {searchMode === 'tag' ? 'tag ' : ''}result{totalMatches === 1 ? '' : 's'} across all sections
          </span>
          {onClearSearch && (
            <button
              type="button"
              onClick={onClearSearch}
              className="border-0 bg-transparent p-0 text-xs text-accent cursor-pointer hover:underline"
            >
              Clear search
            </button>
          )}
          <span className="text-text-faint">Best matches first · ↑↓ · Enter</span>
        </p>
        <div className="flex flex-col gap-4">
          {totalMatches === 0 && (
            <p className="text-center text-text-faint py-12 text-sm">
              {searchMode === 'tag'
                ? 'No tags match. Open a question to add or change tags.'
                : 'Nothing matches that search.'}
            </p>
          )}
          {globalResults.map(({ section: sec, questions: qs }) => {
            const start = flatHits.findIndex((h) => h.sectionId === sec.id);
            return (
              <div key={sec.id}>
                <p className="text-[11px] uppercase tracking-wider text-text-faint font-bold mt-2 mb-1.5 first:mt-0">
                  {sec.title}
                </p>
                <div className="flex flex-col gap-1">
                  {qs.map(({ question: q, matchedKeywords, matchedTags }, qi) => {
                    const hitIndex = start + qi;
                    const active = hitIndex === cursor;
                    const chips = searchMode === 'tag'
                      ? (matchedTags?.length ? matchedTags : q.tags)
                      : matchedKeywords;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        data-search-hit={hitIndex}
                        onClick={() => onNavigateToQuestion(sec.id, q.id)}
                        onMouseEnter={() => setCursor(hitIndex)}
                        className={`text-left py-2 px-2.5 border rounded-lg text-[13.5px] cursor-pointer ${
                          active
                            ? 'border-accent bg-accent-soft text-text'
                            : 'border-border bg-panel text-text-dim hover:bg-panel-2 hover:text-text hover:border-border-strong'
                        }`}
                      >
                        <span className="block">
                          <HighlightedText text={q.q} tokens={searchMode === 'tag' ? [] : tokens} />
                        </span>
                        <span className="mt-0.5 flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-mono text-text-faint">{q.id}</span>
                          <KeywordChips keywords={chips} tokens={tokens} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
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
      <p className="m-0 text-xs text-text-faint tabular-nums pb-2">
        {resultText}
        {questions.length > 0 && <span> · j/k to move · Enter to open</span>}
      </p>
      <IntroPanel content={section.intro} />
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
                isActive={i === cursor}
                onToggle={() => onToggle(`${section.id}/${q.id}`)}
                onAdvance={() => {
                  const currentKey = `${section.id}/${q.id}`;
                  const following = questions[i + 1];
                  const nextKey = following ? `${section.id}/${following.id}` : currentKey;
                  onAdvance?.(currentKey);
                  if (following) setCursor(i + 1);
                  pendingScrollKey.current = nextKey;
                }}
                onRequestAuth={onRequestAuth}
              />
            </div>
          );
        })}
      </div>
    </>
  );
}
