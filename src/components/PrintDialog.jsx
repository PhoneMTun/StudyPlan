import { useState, useRef } from 'react';
import { useBundle } from '../hooks/useBundle';
import { renderMarkdown, renderDiagrams } from '../lib/markdown';

export default function PrintDialog({ visible, onClose }) {
  const { sections, progress, notes } = useBundle();
  const [scope, setScope] = useState('section');
  const [questionsOnly, setQuestionsOnly] = useState(false);
  const printRef = useRef(null);
  const [activeSection] = useState(() => location.hash.slice(1) || sections[0]?.id);

  if (!visible) return null;

  const escapeText = (t) => { const d = document.createElement('span'); d.textContent = t; return d.innerHTML; };

  const progressFor = (id) => progress[id] || { status: 'not-started', starred: false };

  const handlePrint = async () => {
    const source = scope === 'section' ? sections.filter((s) => s.id === activeSection) : sections;
    const groups = source
      .map((section) => ({
        section,
        questions: section.questions.filter((q) => {
          if (scope === 'starred') return progressFor(q.id).starred;
          if (scope === 'priority') return q.priority;
          if (scope === 'review') return progressFor(q.id).status !== 'confident';
          return true;
        }),
      }))
      .filter((g) => g.questions.length > 0);

    if (groups.length === 0) { onClose(); return; }

    const total = groups.reduce((s, g) => s + g.questions.length, 0);
    const scopeLabel = { section: sections.find((s) => s.id === activeSection)?.title || 'Current section', all: 'All sections', starred: 'Starred questions', priority: 'High frequency questions', review: 'Cram sheet: not yet confident' }[scope] || 'Study plan';

    let html = `<header class="print-cover"><h1>Interview Study Plan</h1><p>${escapeText(scopeLabel)} · ${total} question${total === 1 ? '' : 's'} · ${new Date().toLocaleDateString()}</p></header>`;

    for (const { section, questions } of groups) {
      html += `<section class="print-section"><h2 class="print-section-title">${escapeText(section.title)}</h2>`;
      if (!questionsOnly && section.intro?.trim()) {
        html += `<div class="answer print-intro">${renderMarkdown(section.intro)}</div>`;
      }
      let group = null;
      questions.forEach((q, i) => {
        if (q.group && q.group !== group) { group = q.group; html += `<h3 class="print-group">${escapeText(group)}</h3>`; }
        const sub = q.sub?.length ? `<ul class="sub-list">${q.sub.map((s) => `<li>${escapeText(s)}</li>`).join('')}</ul>` : '';
        const answer = questionsOnly ? '<div class="print-blank"></div>' : `<div class="answer">${q.answer?.trim() ? renderMarkdown(q.answer) : '<p class="no-answer">No answer written yet.</p>'}</div>`;
        const noteContent = notes[q.id]?.trim();
        const noteBlock = noteContent
          ? `<div class="print-notes"><h5 class="print-notes-title">My notes</h5><div class="notes">${renderMarkdown(noteContent)}</div></div>`
          : '';
        html += `<article class="print-q"><h4><span class="q-num">${i + 1}.</span> ${escapeText(q.q)}</h4>${sub}${answer}${noteBlock}</article>`;
      });
      html += '</section>';
    }

    if (printRef.current) {
      printRef.current.innerHTML = html;
      await renderDiagrams(printRef.current);
      // Don't unmount this component until after print starts,
      // otherwise `print-root` disappears before the browser prints.
      setTimeout(() => {
        window.print();
        onClose();
      }, 120);
    }
  };

  return (
    <>
      <div onClick={onClose} className="fixed inset-0 z-40 bg-black/40" />
      <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 bg-panel border border-border rounded-xl p-5 shadow-lg max-w-[420px] w-full">
        <h3 className="m-0 mb-2 text-base font-semibold">What should I print?</h3>
        {['section', 'all', 'starred', 'priority', 'review'].map((v) => (
          <label key={v} className="flex items-center gap-2.5 text-[13.5px] cursor-pointer py-0.5">
            <input type="radio" name="scope" value={v} checked={scope === v} onChange={() => setScope(v)} />
            <span>{{ section: 'Current section only', all: 'Everything (all sections)', starred: 'Starred questions only', priority: 'High frequency questions only', review: 'Cram sheet: everything not yet Confident' }[v]}</span>
          </label>
        ))}
        <label className="flex items-center gap-2.5 text-[13.5px] cursor-pointer mt-2 pt-3 border-t border-border text-text-dim">
          <input type="checkbox" checked={questionsOnly} onChange={(e) => setQuestionsOnly(e.target.checked)} />
          <span>Questions only, hide answers (self-test)</span>
        </label>
        <div className="flex justify-end gap-2 mt-4">
          <button onClick={onClose} className="text-[13px] py-[7px] px-[13px] rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong">Cancel</button>
          <button onClick={handlePrint} className="text-[13px] font-medium py-[7px] px-[13px] rounded-lg bg-accent text-white border-0 cursor-pointer hover:brightness-108">Print</button>
        </div>
      </div>
      <div ref={printRef} className="print-root hidden print:block" aria-hidden="true" />
    </>
  );
}
