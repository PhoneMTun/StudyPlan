import { useState, useRef, useCallback, useEffect } from 'react';
import { renderMarkdown, renderDiagrams } from '../lib/markdown';

export default function NotesEditor({ questionId, initialContent, onSave, onDone }) {
  const [value, setValue] = useState(initialContent || '');
  const [saveState, setSaveState] = useState('');
  const [saveClass, setSaveClass] = useState('');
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

  const commit = useCallback((v) => {
    const y = window.scrollY;
    const boxScroll = textareaRef.current?.scrollTop;
    setSaveState('Saving…');
    setSaveClass('');
    try {
      onSave(questionId, v);
      setSaveState('Saved');
      setSaveClass('text-ok');
    } catch {
      setSaveState('Save failed');
      setSaveClass('text-[#c0392b]');
    } finally {
      restoreScroll(y, boxScroll);
    }
  }, [questionId, onSave]);

  const handleChange = (e) => {
    const v = e.target.value;
    setValue(v);
    setSaveState('Unsaved changes');
    setSaveClass('');
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => commit(v), 900);
  };

  const handleKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      commit(value);
    }
  };

  return (
    <div className="[overflow-anchor:none]">
      <div className="grid grid-cols-2 gap-3 max-lg:grid-cols-1 items-start">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={handleChange}
          onBlur={() => commit(value)}
          onKeyDown={handleKeyDown}
          spellCheck={false}
          placeholder="Private notes for this question…"
          className="w-full min-h-[160px] p-2.5 border border-border rounded-lg bg-bg text-text font-mono text-[12.5px] leading-[1.65] resize-y focus:outline-2 focus:outline-accent-soft focus:border-accent"
          style={{ tabSize: 2 }}
        />
        <div
          ref={previewRef}
          className="answer p-2.5 border border-dashed border-border rounded-lg overflow-y-auto min-h-[160px] h-[160px] max-h-[160px] bg-panel max-lg:hidden"
        />
      </div>
      <p className="text-[11.5px] text-text-faint mt-2 mb-0">
        Markdown supported. Use a <code className="text-[11px]">```mermaid</code> fenced block for a diagram and <code className="text-[11px]">```java</code> for code. Saves automatically.
      </p>
      <div className="flex items-center gap-1.5 mt-2.5 flex-wrap">
        <span className={`text-[11.5px] min-w-[84px] text-text-faint ${saveClass}`}>{saveState}</span>
        <span className="flex-1" />
        <button
          onClick={() => { setValue(initialContent || ''); commit(initialContent || ''); }}
          className="text-xs py-1.5 px-2.5 rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong"
        >
          Revert
        </button>
        <button
          onClick={() => { commit(value); onDone(); }}
          className="text-[13px] font-medium py-[7px] px-[13px] rounded-lg bg-accent text-white border-0 cursor-pointer hover:brightness-108"
        >
          Done
        </button>
      </div>
    </div>
  );
}
