import { memo, useMemo, useRef } from 'react';
import { renderMarkdown } from '../lib/markdown';
import { useDiagramHtml } from '../hooks/useDiagramHtml';

function IntroPanel({ content }) {
  const ref = useRef(null);
  const html = useMemo(() => (content?.trim() ? renderMarkdown(content) : ''), [content]);
  useDiagramHtml(ref, html);

  if (!content?.trim()) return null;

  return (
    <section className="mb-4 py-[18px] px-[18px] rounded-[10px] border border-border-strong bg-panel shadow-sm">
      <div ref={ref} className="answer text-[14.5px]" />
    </section>
  );
}

export default memo(IntroPanel);
