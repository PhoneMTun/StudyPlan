import { useState } from 'react';
import { sanitizeTags } from '../lib/tags';

export default function TagEditor({ tags = [], onChange, readOnly, onRequestAuth }) {
  const [draft, setDraft] = useState('');
  const value = sanitizeTags(tags);

  const commit = (raw) => {
    const pieces = String(raw || '')
      .split(/[,，、;；]+/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (!pieces.length) return;
    onChange(sanitizeTags([...value, ...pieces]));
    setDraft('');
  };

  const remove = (tag) => {
    onChange(value.filter((item) => item !== tag));
  };

  if (readOnly) {
    return (
      <div className="flex flex-wrap gap-1.5 items-center">
        {value.length === 0 && (
          <span className="text-[12px] text-text-faint">No tags yet.</span>
        )}
        {value.map((tag) => (
          <span
            key={tag}
            className="text-[11px] leading-none py-1.5 px-2 rounded-full bg-accent-soft text-accent font-semibold"
          >
            {tag}
          </span>
        ))}
        {onRequestAuth && (
          <button
            type="button"
            onClick={() => onRequestAuth('Please log in to edit tags.')}
            className="text-[11px] py-1 px-2 rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text"
          >
            Edit tags
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap gap-1.5 items-center">
        {value.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 text-[11px] leading-none py-1.5 pl-2 pr-1 rounded-full bg-accent-soft text-accent font-semibold"
          >
            {tag}
            <button
              type="button"
              onClick={() => remove(tag)}
              className="border-0 bg-transparent text-accent cursor-pointer text-[13px] leading-none px-0.5"
              aria-label={`Remove ${tag}`}
            >
              ×
            </button>
          </span>
        ))}
        <input
          type="text"
          value={draft}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          placeholder={value.length ? 'Add tag' : 'Add a tag — 标签, JDBC, 事务…'}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              commit(draft);
            } else if (e.key === 'Backspace' && !draft && value.length) {
              remove(value[value.length - 1]);
            }
          }}
          onBlur={() => { if (draft.trim()) commit(draft); }}
          className="min-w-[140px] flex-1 py-1 px-1.5 border-0 bg-transparent text-[13px] text-text focus:outline-none"
        />
      </div>
      <p className="m-0 mt-1 text-[11px] text-text-faint">
        Enter or comma to add. Chinese and other languages work. Backspace removes the last tag.
      </p>
    </div>
  );
}
