'use client';

import { useEffect, useState } from 'react';
import mermaid from 'mermaid';

mermaid.initialize({
  startOnLoad: false,
  theme: 'neutral',
  securityLevel: 'strict',
  // Native SVG <text> instead of <foreignObject> so DOMPurify.sanitize keeps the
  // node labels (foreignObject HTML content is stripped → grey boxes, no text).
  flowchart: { htmlLabels: false },
});

export function MermaidChart({ graphDefinition }: { graphDefinition: string }) {
  const [sanitizedSvg, setSanitizedSvg] = useState<string>('');

  useEffect(() => {
    let isMounted = true;
    const renderChart = async () => {
      try {
        const id = `mermaid-${Math.random().toString(36).substring(2, 9)}`;
        const { svg } = await mermaid.render(id, graphDefinition);
        if (isMounted) {
          // mermaid.render with securityLevel:'strict' already sanitises/escapes
          // the chart; DOMPurify was stripping the SVG text (grey boxes, no labels).
          setSanitizedSvg(svg);
        }
      } catch (err) {
        console.error('[Mermaid Render Error]:', err);
      }
    };

    renderChart();
    return () => {
      isMounted = false;
    };
  }, [graphDefinition]);

  if (!sanitizedSvg) {
    return <div className="animate-pulse bg-gray-100 h-48 rounded-lg" />;
  }

  return <div dangerouslySetInnerHTML={{ __html: sanitizedSvg }} />;
}
