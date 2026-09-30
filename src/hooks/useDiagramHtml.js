import { useLayoutEffect, useRef } from 'react';
import { renderDiagrams } from '../lib/markdown';

export function useDiagramHtml(ref, html) {
  const lastHtml = useRef(null);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return undefined;

    const htmlChanged = lastHtml.current !== html;
    const wiped = Boolean(html)
      && html.includes('data-mermaid')
      && !node.querySelector('.diagram svg, .diagram[data-mermaid], .diagram[data-mermaid-source], .diagram-error');

    if (htmlChanged || wiped || !html) {
      node.innerHTML = html || '';
      lastHtml.current = html;
    }

    if (node.querySelector('.diagram[data-mermaid]')) {
      renderDiagrams(node);
    }
    return undefined;
  });
}
