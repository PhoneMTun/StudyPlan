import { memo, useMemo, useRef } from 'react';
import { renderMarkdown } from '../lib/markdown';
import { useDiagramHtml } from '../hooks/useDiagramHtml';

function NotesView({ content, placeholder }) {
  const ref = useRef(null);
  const html = useMemo(() => (content?.trim() ? renderMarkdown(content) : ''), [content]);
  useDiagramHtml(ref, html);

  if (!content?.trim()) {
    return <p className="text-text-faint italic text-[13px] m-0">{placeholder}</p>;
  }

  return <div ref={ref} className="answer text-[13px]" />;
}

export default memo(NotesView);
