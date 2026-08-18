import { useEffect, useRef } from 'react';
import { renderMarkdown, renderDiagrams } from '../lib/markdown';

export default function AnswerView({ answer }) {
  const ref = useRef(null);

  useEffect(() => {
    if (ref.current) renderDiagrams(ref.current);
  }, [answer]);

  if (!answer?.trim()) {
    return <p className="text-text-faint italic">No answer written yet. Click Edit to add one.</p>;
  }

  return (
    <div
      ref={ref}
      className="answer text-[14.5px]"
      dangerouslySetInnerHTML={{ __html: renderMarkdown(answer) }}
    />
  );
}
