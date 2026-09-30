import { useState, useRef, useCallback, useEffect } from 'react';
import { renderMarkdown, renderDiagrams } from '../lib/markdown';
import { HIGHLIGHT_COLORS, wrapHighlightSelection, wrapTextareaSelection, prefixSelectedLines } from '../lib/annotate';
import AnswerHistory from './AnswerHistory';

function ToolbarButton({ onClick, children, title }) {
  return (
    <button
      type="button"
      title={title}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="text-[11px] py-1 px-2 rounded-md border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong"
    >
      {children}
    </button>
  );
}

export default function AnswerEditor({ sectionId, questionId, initialAnswer, onSave, onDone }) {
  const [value, setValue] = useState(initialAnswer || '');
  const [saveState, setSaveState] = useState('');
  const [saveClass, setSaveClass] = useState('');
  const [historyRevision, setHistoryRevision] = useState(0);
  const [highlightColor, setHighlightColor] = useState('yellow');
  const previewRef = useRef(null);
  const textareaRef = useRef(null);
  const saveTimer = useRef(null);
  const previewTimer = useRef(null);

  const restoreScroll = (y, boxScroll) => {
    requestAnimationFrame(() => {
      window.scrollTo(0, y);
      if (textareaRef.current != null && boxScroll != null) {
        textareaRef.current.scrollTop = boxScroll;
      }
    });
  };

  const updatePreview = useCallback(() => {
    if (previewRef.current) {
      previewRef.current.innerHTML = renderMarkdown(value);
      renderDiagrams(previewRef.current);
    }
  }, [value]);

  useEffect(() => {
    clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(updatePreview, 320);
    return () => clearTimeout(previewTimer.current);
  }, [value, updatePreview]);

  const commit = useCallback(async (v, { bumpHistory = false } = {}) => {
    const y = window.scrollY;
    const boxScroll = textareaRef.current?.scrollTop;
    setSaveState('Saving…');
    setSaveClass('');
    try {
      await onSave(sectionId, questionId, v);
      setSaveState('Saved');
      setSaveClass('text-ok');
      if (bumpHistory) setHistoryRevision((n) => n + 1);
    } catch {
      setSaveState('Save failed');
      setSaveClass('text-[#c0392b]');
    } finally {
      restoreScroll(y, boxScroll);
    }
  }, [sectionId, questionId, onSave]);

  const handleChange = (e) => {
    const v = e.target.value;
    setValue(v);
    setSaveState('Unsaved changes');
    setSaveClass('');
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => commit(v), 900);
  };

  const applyWrap = (before, after = before) => {
    const el = textareaRef.current;
    if (!el) return;
    const { next, start, end } = wrapTextareaSelection(value, el.selectionStart, el.selectionEnd, before, after);
    setValue(next);
    setSaveState('Unsaved changes');
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => commit(next), 900);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start, end);
    });
  };

  const applyHighlight = (color = highlightColor) => {
    const el = textareaRef.current;
    if (!el) return;
    const { next, start, end } = wrapHighlightSelection(value, el.selectionStart, el.selectionEnd, color);
    setValue(next);
    setSaveState('Unsaved changes');
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => commit(next), 900);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start, end);
    });
  };

  const applyList = (kind) => {
    const el = textareaRef.current;
    if (!el) return;
    const { next, start, end } = prefixSelectedLines(value, el.selectionStart, el.selectionEnd, (line, i) => {
      const stripped = line.replace(/^(\s*)(?:[-*+]|\d+\.)\s+/, '$1');
      if (kind === 'ul') return `- ${stripped}`;
      return `${i + 1}. ${stripped}`;
    });
    setValue(next);
    setSaveState('Unsaved changes');
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => commit(next), 900);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start, end);
    });
  };

  const handleKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      commit(value, { bumpHistory: true });
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'h') {
      e.preventDefault();
      applyHighlight();
    }
  };

  return (
    <div className="[overflow-anchor:none]">
      <div className="flex flex-wrap gap-1 mb-2 items-center">
        <ToolbarButton title="Bold" onClick={() => applyWrap('**')}>Bold</ToolbarButton>
        <span className="inline-flex items-center gap-1 py-0.5 px-1 rounded-md border border-border bg-panel">
          {HIGHLIGHT_COLORS.map((color) => (
            <button
              key={color.id}
              type="button"
              title={`Highlight ${color.label}`}
              aria-label={`Highlight ${color.label}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setHighlightColor(color.id);
                applyHighlight(color.id);
              }}
              className={`w-[16px] h-[16px] rounded-full border cursor-pointer ${color.swatch} ${
                highlightColor === color.id ? 'border-text' : 'border-border-strong'
              }`}
            />
          ))}
        </span>
        <ToolbarButton title="Bullet list" onClick={() => applyList('ul')}>• List</ToolbarButton>
        <ToolbarButton title="Numbered list" onClick={() => applyList('ol')}>1. List</ToolbarButton>
      </div>
      <div className="grid grid-cols-2 gap-3 max-lg:grid-cols-1 items-start">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={handleChange}
          onBlur={() => commit(value)}
          onKeyDown={handleKeyDown}
          spellCheck={false}
          className="w-full min-h-[340px] p-3 border border-border-strong rounded-lg bg-bg text-text font-mono text-[12.5px] leading-[1.65] resize-y focus:outline-2 focus:outline-accent-soft focus:border-accent"
          style={{ tabSize: 2 }}
        />
        <div
          ref={previewRef}
          className="answer p-3 border border-dashed border-border rounded-lg overflow-y-auto min-h-[340px] h-[340px] max-h-[340px] bg-panel max-lg:hidden"
        />
      </div>
      <p className="text-[11.5px] text-text-faint mt-2 mb-0">
        Select text and pick a highlight color, or press ⌘⇧H / Ctrl+Shift+H. Marks use <code className="text-[11px]">{'{=like this=}'}</code> or <code className="text-[11px]">{'{=green:like this=}'}</code>, so they do not collide with <code className="text-[11px]">==</code> in code.
      </p>
      <div className="mt-3.5 pt-3 border-t border-border">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className={`text-[11.5px] min-w-[84px] text-text-faint ${saveClass}`}>{saveState}</span>
          <span className="flex-1" />
          <button
            onClick={() => { setValue(initialAnswer || ''); commit(initialAnswer || ''); }}
            className="text-xs py-1.5 px-2.5 rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong"
          >
            Revert
          </button>
          <button
            onClick={() => { commit(value, { bumpHistory: true }).then(() => onDone()); }}
            className="text-[13px] font-medium py-[7px] px-[13px] rounded-lg bg-accent text-white border-0 cursor-pointer hover:brightness-108"
          >
            Done
          </button>
        </div>
        <div className="mt-2">
          <AnswerHistory
            sectionId={sectionId}
            questionId={questionId}
            revision={historyRevision}
            onRestore={(answer) => {
              setValue(answer);
              setSaveState('Restored');
              setSaveClass('text-ok');
              setHistoryRevision((n) => n + 1);
            }}
          />
        </div>
      </div>
    </div>
  );
}
