import { useState, useCallback } from 'react';
import { useBundle } from '../hooks/useBundle';
import { useAuth } from '../hooks/useAuth';
import AnswerView from './AnswerView';
import AnswerEditor from './AnswerEditor';
import AnswerHistory from './AnswerHistory';
import NotesView from './NotesView';
import NotesEditor from './NotesEditor';
import TagEditor from './TagEditor';
import { tagsFromQuestion } from '../lib/tags';

const STATUSES = [
  ['not-started', 'Not started'],
  ['learning', 'Learning'],
  ['confident', 'Confident'],
];

export default function QuestionCard({ section, question, index, isOpen, isActive, onToggle, onAdvance, onRequestAuth }) {
  const { progress, notes, updateProgress, updateAnswer, updateNote, updateTags } = useBundle();
  const { user, requireAuth } = useAuth();
  const [editing, setEditing] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [editingTags, setEditingTags] = useState(false);

  const p = progress[question.id] || { status: 'not-started', starred: false };
  const statusLabel = STATUSES.find(([v]) => v === p.status)?.[1] || 'Not started';

  const gate = useCallback(async (fn, reason) => {
    if (user) return fn();
    // Show the auth modal immediately; then wait for the user to complete/close it.
    onRequestAuth?.(reason);
    const ok = await requireAuth();
    if (ok) fn();
  }, [user, requireAuth, onRequestAuth]);

  const handleStar = (e) => {
    e.stopPropagation();
    gate(() => updateProgress(question.id, { starred: !p.starred }), 'Please log in to star questions.');
  };

  const handleStatusChange = (e) => {
    e.stopPropagation();
    const val = e.target.value;
    gate(() => {
      updateProgress(question.id, { status: val });
      if (val === 'confident' && isOpen) onAdvance?.();
    }, 'Please log in to update progress.');
  };

  const handleEdit = () => gate(() => setEditing(true), 'Please log in to edit answers.');

  const handleEditNotes = () => gate(() => setEditingNotes(true), 'Please log in to save notes.');

  const handleEditTags = () => gate(() => setEditingTags(true), 'Please log in to edit tags.');

  const handleSaveNote = useCallback((qid, content) => {
    updateNote(qid, content);
  }, [updateNote]);

  const handleSave = useCallback(async (sid, qid, answer) => {
    await updateAnswer(sid, qid, answer);
  }, [updateAnswer]);

  const handleHighlight = useCallback((next) => {
    gate(() => updateAnswer(section.id, question.id, next), 'Please log in to highlight answers.');
  }, [gate, updateAnswer, section.id, question.id]);

  const handleTagsChange = useCallback((tags) => {
    gate(() => updateTags(section.id, question.id, tags), 'Please log in to edit tags.');
  }, [gate, updateTags, section.id, question.id]);

  const tags = tagsFromQuestion(question);

  const badgeClass = p.status === 'learning' ? 'bg-warn-soft text-warn' : p.status === 'confident' ? 'bg-ok-soft text-ok' : 'bg-panel-2 text-text-faint';

  return (
    <article
      data-question-key={`${section.id}/${question.id}`}
      className={`bg-panel border rounded-[10px] shadow-sm overflow-visible [overflow-anchor:none] scroll-mt-28 ${
        isActive ? 'border-accent ring-1 ring-accent' : isOpen ? 'border-border-strong' : 'border-border'
      }`}
    >
      <div
        onClick={onToggle}
        className="grid grid-cols-[34px_1fr_auto] items-start gap-2.5 py-[13px] px-[15px] cursor-pointer select-none hover:bg-panel-2"
      >
        <span className="text-xs tabular-nums text-text-faint font-mono">{String(index + 1).padStart(2, '0')}</span>
        <div className="min-w-0">
          <h3 className="m-0 text-[14.5px] font-[550] leading-[1.5]">
            {question.q}
            {question.priority && <span className="text-star ml-1.5 text-[11px] align-[2px]">●</span>}
          </h3>
          {tags.length > 0 && (
            <span className="mt-1.5 flex flex-wrap gap-1">
              {tags.slice(0, 4).map((tag) => (
                <span
                  key={tag}
                  className="text-[10px] leading-none py-1 px-1.5 rounded-full bg-accent-soft text-accent font-semibold"
                >
                  {tag}
                </span>
              ))}
              {tags.length > 4 && (
                <span className="text-[10px] leading-none py-1 px-1.5 text-text-faint">+{tags.length - 4}</span>
              )}
            </span>
          )}
        </div>
        <span className="flex items-center gap-[7px]">
          <span className={`text-[10.5px] font-bold tracking-wide uppercase py-0.5 px-[7px] rounded-[5px] whitespace-nowrap ${badgeClass}`}>
            {statusLabel}
          </span>
          <button
            onClick={handleStar}
            className={`border-0 bg-none cursor-pointer text-[15px] leading-none p-0.5 ${p.starred ? 'text-star' : 'text-border-strong'}`}
            title="Star this question"
          >
            ★
          </button>
        </span>
      </div>

      {isOpen && (
        <div className="px-[15px] pb-4 pl-[59px] max-md:pl-[15px]">
          {question.sub?.length > 0 && (
            <ul className="m-0 mb-3.5 pl-[18px] list-disc list-outside text-text-dim text-[13.5px]">
              {question.sub.map((s, i) => <li key={i} className="mb-0.5">{s}</li>)}
            </ul>
          )}

          {editing ? (
            <AnswerEditor
              sectionId={section.id}
              questionId={question.id}
              initialAnswer={question.answer}
              onSave={handleSave}
              onDone={() => setEditing(false)}
            />
          ) : (
            <>
              <AnswerView
                answer={question.answer}
                onHighlight={user ? handleHighlight : undefined}
              />
              <div className="mt-3.5 pt-3 border-t border-border">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <select
                    value={p.status}
                    onChange={handleStatusChange}
                    onClick={(e) => e.stopPropagation()}
                    className="text-xs py-1.5 px-2 rounded-[7px] border border-border bg-panel text-text-dim cursor-pointer"
                  >
                    {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  <button onClick={handleEdit} className="text-xs py-1.5 px-2.5 rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong">
                    {question.answer?.trim() ? 'Edit answer' : 'Write answer'}
                  </button>
                  <button
                    onClick={() => { navigator.clipboard.writeText(`## ${question.q}\n\n${question.answer || ''}`); }}
                    className="text-xs py-1.5 px-2.5 rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong"
                  >
                    Copy
                  </button>
                </div>
                {user && (
                  <div className="mt-2">
                    <AnswerHistory
                      sectionId={section.id}
                      questionId={question.id}
                      onRestore={(answer) => {
                        updateAnswer(section.id, question.id, answer);
                      }}
                    />
                  </div>
                )}
              </div>

              <div className="mt-3.5 pt-3 border-t border-border">
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="text-[11px] uppercase tracking-wider text-text-faint font-bold">
                    Tags
                  </span>
                  {!editingTags && (
                    <button
                      onClick={handleEditTags}
                      className="text-xs py-1 px-2 rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong"
                    >
                      {tags.length ? 'Edit tags' : 'Add tags'}
                    </button>
                  )}
                  {editingTags && (
                    <button
                      onClick={() => setEditingTags(false)}
                      className="text-xs py-1 px-2 rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong"
                    >
                      Done
                    </button>
                  )}
                </div>
                <div
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <TagEditor
                    tags={tags}
                    onChange={handleTagsChange}
                    readOnly={!editingTags}
                  />
                </div>
              </div>

              <div className="mt-3.5 pt-3 border-t border-border">
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="text-[11px] uppercase tracking-wider text-text-faint font-bold">
                    My notes
                  </span>
                  {user && !editingNotes && (
                    <button
                      onClick={handleEditNotes}
                      className="text-xs py-1 px-2 rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong"
                    >
                      {notes[question.id]?.trim() ? 'Edit notes' : 'Add notes'}
                    </button>
                  )}
                </div>
                {editingNotes ? (
                  <NotesEditor
                    questionId={question.id}
                    initialContent={notes[question.id] || ''}
                    onSave={handleSaveNote}
                    onDone={() => setEditingNotes(false)}
                  />
                ) : (
                  <NotesView
                    content={notes[question.id]}
                    placeholder={user ? 'No notes yet. Click Add notes to write private markdown.' : 'Log in to save private notes'}
                  />
                )}
              </div>
            </>
          )}
        </div>
      )}
    </article>
  );
}
