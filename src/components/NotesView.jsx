import { useEffect, useRef } from 'react';
import { renderMarkdown, renderDiagrams } from '../lib/markdown';

export default function NotesView({ content, placeholder }) {
  const ref = useRef(null);

  useEffect(() => {
    if (ref.current) renderDiagrams(ref.current);
  }, [content]);

  if (!content?.trim()) {
    return <p className="text-text-faint italic text-[13px] m-0">{placeholder}</p>;
  }

  return (
    <div
      ref={ref}
      className="answer text-[13px]"
      dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }}
    />
  );
}
