/** UML line ends, drawn once and referenced by every edge.
 *
 *  All of them share the edge's ink and are hollow — in UML a relation's kind is
 *  read from the shape of its end and whether the line is dashed, never from
 *  colour. Two relations in different colours would say nothing a printout or a
 *  colour-blind reader could recover. */
export function EdgeMarkers() {
  const ink = 'rgba(var(--line), 0.5)';
  const fill = 'var(--surface)';
  return (
    <defs>
      {/* Generalization: hollow triangle, at the general concept. */}
      <marker id="m-generalization" viewBox="0 0 12 12" refX="11" refY="6"
        markerWidth="11" markerHeight="11" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M1 1 L11 6 L1 11 Z" fill={fill} stroke={ink} strokeWidth="1.1" strokeLinejoin="round" />
      </marker>

      {/* Aggregation: hollow diamond, at the whole. */}
      <marker id="m-aggregation" viewBox="0 0 16 10" refX="1" refY="5"
        markerWidth="14" markerHeight="10" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M1 5 L8 1 L15 5 L8 9 Z" fill={fill} stroke={ink} strokeWidth="1.1" strokeLinejoin="round" />
      </marker>

      {/* Composition: the same diamond, filled. */}
      <marker id="m-composition" viewBox="0 0 16 10" refX="1" refY="5"
        markerWidth="14" markerHeight="10" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M1 5 L8 1 L15 5 L8 9 Z" fill={ink} stroke={ink} strokeWidth="1.1" strokeLinejoin="round" />
      </marker>

      {/* Dependency: open arrowhead, no bar across the back. */}
      <marker id="m-dependency" viewBox="0 0 12 12" refX="10" refY="6"
        markerWidth="11" markerHeight="11" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M2 1 L10 6 L2 11" fill="none" stroke={ink} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      </marker>
    </defs>
  );
}

/** How each notation is drawn: which end carries a marker, and whether the line
 *  is dashed. */
export const EDGE_STYLE: Record<string, { markerStart?: string; markerEnd?: string; dash?: string }> = {
  association: {},
  generalization: { markerEnd: 'url(#m-generalization)' },
  aggregation: { markerStart: 'url(#m-aggregation)' },
  composition: { markerStart: 'url(#m-composition)' },
  dependency: { markerEnd: 'url(#m-dependency)', dash: '6 4' },
};
