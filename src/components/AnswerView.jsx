import { forwardRef, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { renderMarkdown } from '../lib/markdown';
import { HIGHLIGHT_COLORS, toggleHighlight, collapseText } from '../lib/annotate';
import { useDiagramHtml } from '../hooks/useDiagramHtml';

function collapsedTextMap(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node.parentElement?.closest('pre, .diagram')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let text = '';
  const map = [];
  let pendingSpace = false;
  let node;
  while ((node = walker.nextNode())) {
    const value = node.data;
    for (let i = 0; i < value.length; i += 1) {
      const ch = value[i];
      if (/\s/.test(ch)) {
        pendingSpace = text.length > 0;
        continue;
      }
      if (pendingSpace) {
        text += ' ';
        map.push({ node, offset: i });
        pendingSpace = false;
      }
      text += ch;
      map.push({ node, offset: i });
    }
  }
  return { text, map };
}

function restoreVisibleSelection(root, needle, prefixLength) {
  const target = collapseText(needle);
  if (!root || !target) return null;
  const { text, map } = collapsedTextMap(root);
  const matches = [];
  let from = 0;
  while (from <= text.length - target.length) {
    const idx = text.indexOf(target, from);
    if (idx < 0) break;
    matches.push(idx);
    from = idx + 1;
  }
  if (!matches.length) return null;
  let start = matches[0];
  if (Number.isFinite(prefixLength)) {
    start = matches.reduce((best, idx) => (
      Math.abs(idx - prefixLength) < Math.abs(best - prefixLength) ? idx : best
    ));
  }
  const begin = map[start];
  const last = map[start + target.length - 1];
  if (!begin || !last) return null;
  const range = document.createRange();
  range.setStart(begin.node, begin.offset);
  range.setEnd(last.node, last.offset + 1);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  return {
    rect: range.getBoundingClientRect(),
    color: begin.node.parentElement?.closest?.('mark.answer-mark')?.dataset?.markColor || null,
  };
}

const AnswerHtml = memo(forwardRef(function AnswerHtml({ html, onMouseUp }, ref) {
  useDiagramHtml(ref, html);
  return (
    <div
      ref={ref}
      className="answer text-[14.5px]"
      onMouseUp={onMouseUp}
    />
  );
}));

export default function AnswerView({ answer, onHighlight }) {
  const ref = useRef(null);
  const pendingRestore = useRef(null);
  const [menu, setMenu] = useState(null);
  const [draft, setDraft] = useState(null);
  const source = draft ?? answer;
  const html = useMemo(() => (source?.trim() ? renderMarkdown(source) : ''), [source]);

  useEffect(() => {
    setDraft(null);
  }, [answer]);

  useEffect(() => {
    const pending = pendingRestore.current;
    if (!pending || !ref.current) return undefined;
    pendingRestore.current = null;
    const id = requestAnimationFrame(() => {
      const restored = restoreVisibleSelection(ref.current, pending.text, pending.prefixLength);
      if (!restored) return;
      setMenu({
        text: pending.text,
        prefixLength: pending.prefixLength,
        color: restored.color || pending.color,
        top: Math.max(8, restored.rect.top - 48),
        left: Math.min(window.innerWidth - 280, Math.max(8, restored.rect.left)),
      });
    });
    return () => cancelAnimationFrame(id);
  }, [html]);

  useEffect(() => {
    const hide = () => setMenu(null);
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, []);

  useEffect(() => {
    if (!menu) return undefined;
    const onDown = (e) => {
      if (e.target.closest?.('[data-highlight-menu]')) return;
      if (ref.current?.contains(e.target)) return;
      setMenu(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menu]);

  const captureSelection = useCallback(() => {
    if (!onHighlight) {
      setMenu(null);
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !ref.current) {
      setMenu(null);
      return;
    }
    if (!ref.current.contains(sel.anchorNode)) {
      setMenu(null);
      return;
    }
    const range = sel.getRangeAt(0);
    const ancestor = range.commonAncestorContainer;
    const ancestorEl = ancestor?.nodeType === 1 ? ancestor : ancestor?.parentElement;
    if (ancestorEl?.closest?.('pre, .diagram')) {
      setMenu(null);
      return;
    }
    const node = sel.anchorNode?.nodeType === 1 ? sel.anchorNode : sel.anchorNode?.parentElement;
    const before = document.createRange();
    before.selectNodeContents(ref.current);
    before.setEnd(range.startContainer, range.startOffset);
    const text = collapseText(
      [...Array(sel.rangeCount)]
        .map((_, i) => sel.getRangeAt(i).toString())
        .join(' ')
    );
    if (!text) {
      setMenu(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    const mark = node?.closest?.('mark.answer-mark');
    setMenu({
      text,
      prefixLength: collapseText(before.toString()).length,
      top: Math.max(8, rect.top - 48),
      left: Math.min(window.innerWidth - 280, Math.max(8, rect.left)),
      color: mark?.dataset?.markColor || null,
    });
  }, [onHighlight]);

  if (!source?.trim()) {
    return <p className="text-text-faint italic">No answer written yet. Click Edit to add one.</p>;
  }

  const apply = (color) => {
    if (!menu?.text || !onHighlight) return;
    const { next, ok } = toggleHighlight(source, menu.text, color, {
      prefixLength: menu.prefixLength,
    });
    if (!ok) return;
    if (color == null) {
      pendingRestore.current = null;
      setDraft(next);
      onHighlight(next);
      setMenu(null);
      window.getSelection()?.removeAllRanges();
      return;
    }
    pendingRestore.current = {
      text: menu.text,
      prefixLength: menu.prefixLength,
      color,
    };
    setDraft(next);
    onHighlight(next);
    setMenu((current) => current ? { ...current, color } : current);
  };

  return (
    <div className="relative">
      <AnswerHtml ref={ref} html={html} onMouseUp={onHighlight ? captureSelection : undefined} />
      {menu && onHighlight && (
        <div
          data-highlight-menu
          style={{ top: menu.top, left: menu.left }}
          className="fixed z-40 flex items-center gap-1 py-1 px-1.5 rounded-lg border border-border-strong bg-panel shadow-md"
          onMouseDown={(e) => e.preventDefault()}
        >
          {HIGHLIGHT_COLORS.map((color) => (
            <button
              key={color.id}
              type="button"
              title={color.label}
              aria-label={color.label}
              onClick={() => apply(color.id)}
              className={`w-[22px] h-[22px] rounded-full border cursor-pointer ${color.swatch} ${
                menu.color === color.id ? 'border-text' : 'border-border-strong'
              }`}
            />
          ))}
          <button
            type="button"
            onClick={() => apply(null)}
            className="text-[11px] font-semibold py-1 px-1.5 rounded-md border-0 bg-transparent text-text-dim cursor-pointer hover:text-text"
          >
            Remove
          </button>
        </div>
      )}
    </div>
  );
}
