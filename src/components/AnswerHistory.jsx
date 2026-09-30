import { useState, useEffect, useCallback } from 'react';
import { api } from '../api';

function formatWhen(iso) {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Just now';
  const date = parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  const delta = Date.now() - parsed.getTime();
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  let relative = '';
  if (delta < minute) relative = 'Just now';
  else if (delta < hour) relative = `${Math.floor(delta / minute)} min ago`;
  else if (delta < day) relative = `${Math.floor(delta / hour)} hr ago`;
  else if (delta < 7 * day) relative = `${Math.floor(delta / day)} day${delta < 2 * day ? '' : 's'} ago`;
  return relative ? `${date} · ${relative}` : date;
}

export default function AnswerHistory({ sectionId, questionId, revision = 0, onRestore }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [restoringId, setRestoringId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [clearing, setClearing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getAnswerHistory(sectionId, questionId);
      setItems(data.history || []);
    } catch (err) {
      setError(err.message || 'Could not load history');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [sectionId, questionId]);

  useEffect(() => {
    load();
  }, [load, revision]);

  const handleRestore = async (historyId) => {
    setRestoringId(historyId);
    setError('');
    try {
      const data = await api.restoreAnswer(sectionId, questionId, historyId);
      onRestore?.(data.answer);
      await load();
    } catch (err) {
      setError(err.message || 'Restore failed');
    } finally {
      setRestoringId(null);
    }
  };

  const handleUndo = () => {
    if (items.length > 0) handleRestore(items[0].id);
  };

  const handleDelete = async (historyId) => {
    setDeletingId(historyId);
    setError('');
    try {
      await api.deleteAnswerHistory(sectionId, questionId, historyId);
      await load();
    } catch (err) {
      setError(err.message || 'Delete failed');
    } finally {
      setDeletingId(null);
    }
  };

  const handleClear = async () => {
    setClearing(true);
    setError('');
    try {
      await api.clearAnswerHistory(sectionId, questionId);
      await load();
    } catch (err) {
      setError(err.message || 'Could not clear history');
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="w-full">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            const next = !open;
            setOpen(next);
            if (next) load();
          }}
          className={`text-xs py-1.5 px-2.5 rounded-lg border cursor-pointer ${open ? 'border-accent text-text bg-accent-soft' : 'border-border bg-panel text-text-dim hover:text-text hover:border-border-strong'}`}
        >
          History{items.length > 0 ? ` (${items.length})` : ''}
        </button>
        {items.length > 0 && (
          <>
            <button
              type="button"
              onClick={handleUndo}
              disabled={restoringId !== null || deletingId !== null || clearing}
              className="text-xs py-1.5 px-2.5 rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong disabled:opacity-50"
            >
              Undo last save
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={clearing || deletingId !== null}
              className="text-xs py-1.5 px-2.5 rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong disabled:opacity-50"
            >
              {clearing ? 'Clearing…' : 'Clear all'}
            </button>
          </>
        )}
      </div>

      {open && (
        <div className="relative z-30 mt-2 w-full max-h-[280px] overflow-y-auto rounded-lg border border-border-strong bg-panel shadow-md p-2">
          {loading && <p className="text-xs text-text-faint m-1">Loading…</p>}
          {error && <p className="text-xs text-[#c0392b] m-1">{error}</p>}
          {!loading && !error && items.length === 0 && (
            <p className="text-xs text-text-faint m-1">No previous versions yet. After you change and save an answer, the old version shows up here.</p>
          )}
          {!loading && items.map((item) => (
            <div key={item.id} className="flex items-start gap-2 py-2 px-1.5 border-b border-border last:border-0">
              <div className="flex-1 min-w-0">
                <p className="text-[11px] text-text-faint m-0 mb-0.5">{formatWhen(item.savedAt)} · {item.length} chars</p>
                <p className="text-xs text-text-dim m-0 truncate">{item.preview || '(empty)'}</p>
              </div>
              <button
                type="button"
                onClick={() => handleRestore(item.id)}
                disabled={restoringId === item.id || deletingId !== null}
                className="shrink-0 text-[11px] py-1 px-2 rounded-md border border-border bg-panel-2 text-text-dim cursor-pointer hover:text-text disabled:opacity-50"
              >
                {restoringId === item.id ? '…' : 'Restore'}
              </button>
              <button
                type="button"
                onClick={() => handleDelete(item.id)}
                disabled={deletingId === item.id || restoringId !== null}
                className="shrink-0 text-[11px] py-1 px-2 rounded-md border border-border bg-panel-2 text-text-dim cursor-pointer hover:text-[#c0392b] disabled:opacity-50"
              >
                {deletingId === item.id ? '…' : 'Delete'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
