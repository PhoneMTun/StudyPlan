import { useState, useRef, useCallback, useEffect } from 'react';
import { renderMarkdown, renderDiagrams } from '../lib/markdown';
import AnswerHistory from './AnswerHistory';

export default function AnswerEditor({ sectionId, questionId, initialAnswer, onSave, onDone }) {
  const [value, setValue] = useState(initialAnswer || '');
  const [saveState, setSaveState] = useState('');
  const [saveClass, setSaveClass] = useState('');
  const [historyRevision, setHistoryRevision] = useState(0);
  const previewRef = useRef(null);
  const saveTimer = useRef(null);
  const previewTimer = useRef(null);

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

  const commit = useCallback(async (v) => {
    setSaveState('Saving…');
    setSaveClass('');
    try {
      await onSave(sectionId, questionId, v);
      setSaveState('Saved');
      setSaveClass('text-ok');
      setHistoryRevision((n) => n + 1);
    } catch {
      setSaveState('Save failed');
      setSaveClass('text-[#c0392b]');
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

  const handleKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      commit(value);
    }
  };

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 max-lg:grid-cols-1">
        <textarea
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
          className="answer p-3 border border-dashed border-border rounded-lg overflow-y-auto max-h-[520px] bg-panel max-lg:hidden"
        />
      </div>
      <p className="text-[11.5px] text-text-faint mt-2 mb-0">
        Markdown supported. Use a <code className="text-[11px]">```mermaid</code> fenced block for a diagram and <code className="text-[11px]">```java</code> for code. Saves automatically.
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
            onClick={() => { commit(value).then(() => onDone()); }}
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
