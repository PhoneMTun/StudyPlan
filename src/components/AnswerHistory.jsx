import { useState, useEffect, useCallback } from 'react';
import { api } from '../api';

function formatWhen(iso) {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function AnswerHistory({ sectionId, questionId, onRestore }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [restoringId, setRestoringId] = useState(null);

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
  }, [load]);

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

  return (
    <div className="relative">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="text-xs py-1.5 px-2.5 rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong"
        >
          History{items.length > 0 ? ` (${items.length})` : ''}
        </button>
        {items.length > 0 && (
          <button
            type="button"
            onClick={handleUndo}
            disabled={restoringId !== null}
            className="text-xs py-1.5 px-2.5 rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong disabled:opacity-50"
          >
            Undo last save
          </button>
        )}
      </div>

      {open && (
        <div className="absolute right-0 z-20 mt-1.5 w-[min(420px,calc(100vw-2rem))] max-h-[280px] overflow-y-auto rounded-lg border border-border-strong bg-panel shadow-lg p-2">
          {loading && <p className="text-xs text-text-faint m-1">Loading…</p>}
          {error && <p className="text-xs text-[#c0392b] m-1">{error}</p>}
          {!loading && !error && items.length === 0 && (
            <p className="text-xs text-text-faint m-1">No previous versions yet. Edits are saved here after you change an answer.</p>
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
                disabled={restoringId === item.id}
                className="shrink-0 text-[11px] py-1 px-2 rounded-md border border-border bg-panel-2 text-text-dim cursor-pointer hover:text-text disabled:opacity-50"
              >
                {restoringId === item.id ? '…' : 'Restore'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
