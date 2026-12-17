const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export function Icon({ name, size = 16 }: { name: string; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 20 20', ...S };
  switch (name) {
    case 'stakeholder':
      return <svg {...p}><circle cx="10" cy="6.5" r="3" /><path d="M4 16.5c0-3 2.7-4.8 6-4.8s6 1.8 6 4.8" /></svg>;
    // The project half. A party is people rather than a person, a risk is the
    // sign it wears everywhere, an activity is bars on a timeline, and a
    // milestone is the flag planted on the day it is judged by.
    case 'party':
      return <svg {...p}><circle cx="8" cy="7" r="2.6" /><path d="M2.8 16.2c0-2.7 2.3-4.3 5.2-4.3s5.2 1.6 5.2 4.3" /><path d="M13.4 5.2a2.6 2.6 0 0 1 0 5" /><path d="M14.6 12.1c1.6.5 2.6 1.9 2.6 4.1" /></svg>;
    case 'risk':
      return <svg {...p}><path d="M8.6 4.2 2.9 14.4a1.6 1.6 0 0 0 1.4 2.4h11.4a1.6 1.6 0 0 0 1.4-2.4L11.4 4.2a1.6 1.6 0 0 0-2.8 0Z" /><path d="M10 8.8v3.1M10 14.4v.1" /></svg>;
    case 'activity':
      return <svg {...p}><rect x="3" y="4" width="7.5" height="3.4" rx="1.4" /><rect x="6.5" y="8.3" width="9" height="3.4" rx="1.4" /><rect x="4.5" y="12.6" width="6.5" height="3.4" rx="1.4" /></svg>;
    case 'milestone':
      return <svg {...p}><path d="M5.2 16.8V3.4" /><path d="M5.2 4.2h9.6l-2.3 3.3 2.3 3.3H5.2Z" /></svg>;
    case 'map':
      return <svg {...p}><path d="M3.5 16.5V5.2L8 3.4v11.3zM8 14.7l4-1.3V2.6L8 3.4zM12 13.4l4.5 1.8V3.9L12 2.6z" /></svg>;
    case 'plan':
      return <svg {...p}><rect x="3.5" y="4" width="13" height="12.5" rx="2" /><path d="M3.5 8h13M8 8v8.5" /></svg>;
    case 'zoom-in':
      return <svg {...p}><circle cx="8.8" cy="8.8" r="5" /><path d="m12.6 12.6 3.6 3.6M6.6 8.8h4.4M8.8 6.6v4.4" /></svg>;
    case 'zoom-out':
      return <svg {...p}><circle cx="8.8" cy="8.8" r="5" /><path d="m12.6 12.6 3.6 3.6M6.6 8.8h4.4" /></svg>;
    case 'fit':
      return <svg {...p}><path d="M3.5 7V4.5a1 1 0 0 1 1-1H7M13 3.5h2.5a1 1 0 0 1 1 1V7M16.5 13v2.5a1 1 0 0 1-1 1H13M7 16.5H4.5a1 1 0 0 1-1-1V13" /></svg>;
    case 'need':
      return <svg {...p}><circle cx="10" cy="10" r="6.2" /></svg>;
    case 'concept':
      return <svg {...p}><circle cx="6.5" cy="7" r="2.6" /><circle cx="13.5" cy="13" r="2.6" /><path d="M8.6 8.9 11.4 11.1" /></svg>;
    // Filled, so it reads as a mark on the thing rather than a button.
    case 'star':
      return <svg {...p}><path d="m10 3 2.1 4.4 4.8.6-3.5 3.3.9 4.8L10 13.8l-4.3 2.3.9-4.8L3.1 8l4.8-.6Z" fill="currentColor" /></svg>;
    // A drop of paint: colouring things by what they are.
    case 'palette':
      return <svg {...p}><path d="M10 3.2c2.6 3.1 4.6 5.6 4.6 8.2a4.6 4.6 0 0 1-9.2 0c0-2.6 2-5.1 4.6-8.2Z" /></svg>;
    case 'undo':
      return <svg {...p}><path d="M7 5.5 3.5 9l3.5 3.5" /><path d="M3.5 9h7.8a4.2 4.2 0 0 1 0 8.4H7" /></svg>;
    // Two columns of dots: the mark a thing is carried by, everywhere.
    case 'grip':
      return <svg {...p}><circle cx="7.6" cy="5" r="1.05" fill="currentColor" stroke="none" /><circle cx="12.4" cy="5" r="1.05" fill="currentColor" stroke="none" /><circle cx="7.6" cy="10" r="1.05" fill="currentColor" stroke="none" /><circle cx="12.4" cy="10" r="1.05" fill="currentColor" stroke="none" /><circle cx="7.6" cy="15" r="1.05" fill="currentColor" stroke="none" /><circle cx="12.4" cy="15" r="1.05" fill="currentColor" stroke="none" /></svg>;
    // One sheet behind another: a copy.
    case 'copy':
      return <svg {...p}><rect x="7" y="7" width="9.5" height="9.5" rx="1.8" /><path d="M13 7V5.3a1.8 1.8 0 0 0-1.8-1.8H5.3A1.8 1.8 0 0 0 3.5 5.3v5.9A1.8 1.8 0 0 0 5.3 13H7" /></svg>;
    case 'hand':
      return <svg {...p}><path d="M7 9V5.2a1.3 1.3 0 0 1 2.6 0V9m0-.6V4.6a1.3 1.3 0 0 1 2.6 0V9m0-.4V5.9a1.3 1.3 0 0 1 2.6 0V11a5.5 5.5 0 0 1-5.5 5.5A4.7 4.7 0 0 1 4.4 12L4 10.4a1.3 1.3 0 0 1 2.4-1L7 11" /></svg>;
    case 'select':
      return <svg {...p}><path d="M5 3.5 15 10l-4.2 1.1L8.7 16Z" /></svg>;
    // Relation icons are the notation itself in miniature, so the palette reads
    // the same way the canvas does.
    case 'notation-association':
      return <svg {...p}><path d="M2.5 10h15" /></svg>;
    case 'notation-generalization':
      return <svg {...p}>
        <path d="M2.5 10h9" />
        <path d="M11.5 6.2 17.5 10l-6 3.8Z" fill="var(--surface)" />
      </svg>;
    case 'notation-aggregation':
      return <svg {...p}>
        <path d="M2.5 10 6 7.2 9.5 10 6 12.8Z" fill="var(--surface)" />
        <path d="M9.5 10h8" />
      </svg>;
    case 'notation-composition':
      return <svg {...p}>
        <path d="M2.5 10 6 7.2 9.5 10 6 12.8Z" fill="currentColor" />
        <path d="M9.5 10h8" />
      </svg>;
    case 'notation-dependency':
      return <svg {...p}>
        <path d="M2.5 10h10" strokeDasharray="3 2.4" />
        <path d="M12.5 6.6 17.5 10l-5 3.4" fill="none" />
      </svg>;
    case 'right':
      return <svg {...p}><path d="M7.5 4.5 13 10l-5.5 5.5" /></svg>;
    case 'left':
      return <svg {...p}><path d="M12.5 4.5 7 10l5.5 5.5" /></svg>;
    case 'scope':
      return <svg {...p}><circle cx="10" cy="10" r="2.6" /><circle cx="10" cy="10" r="6.6" strokeDasharray="2.6 2.6" /></svg>;
    case 'show':
      return <svg {...p}><path d="M3 10s2.9-4.5 7-4.5 7 4.5 7 4.5-2.9 4.5-7 4.5S3 10 3 10Z" /><circle cx="10" cy="10" r="1.9" /></svg>;
    case 'hide':
      return <svg {...p}><path d="M3 10s2.9-4.5 7-4.5c1.3 0 2.5.45 3.5 1.1M17 10s-2.9 4.5-7 4.5c-1.3 0-2.5-.45-3.5-1.1" /><path d="m4 16 12-12" /></svg>;
    case 'save':
      return <svg {...p}><path d="M4.5 4.5h8.5L16 7.5v8h-11z" /><path d="M7 4.5v4h5v-4M7 15.5v-3.5h6v3.5" /></svg>;
    case 'book':
      return <svg {...p}><path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H16v12H5.5A1.5 1.5 0 0 0 4 16.5Z" /><path d="M4 16.5A1.5 1.5 0 0 0 5.5 18H16v-3" /></svg>;
    case 'sheet':
      return <svg {...p}><rect x="3" y="4" width="14" height="12" rx="1.5" /><path d="M3 8h14M8 8v8M13 8v8" /></svg>;
    case 'light':
      return <svg {...p}><circle cx="10" cy="10" r="3.6" /><path d="M10 2.6v1.8M10 15.6v1.8M17.4 10h-1.8M4.4 10H2.6M15.2 4.8l-1.3 1.3M6.1 13.9l-1.3 1.3M15.2 15.2l-1.3-1.3M6.1 6.1 4.8 4.8" /></svg>;
    case 'dark':
      return <svg {...p}><path d="M16 11.7A6.6 6.6 0 0 1 8.3 4a6.8 6.8 0 1 0 7.7 7.7Z" /></svg>;
    case 'auto-theme':
      return <svg {...p}><circle cx="10" cy="10" r="7" /><path d="M10 3a7 7 0 0 1 0 14Z" fill="currentColor" stroke="none" /></svg>;
    case 'rename':
      return <svg {...p}><path d="M4 16h12" /><path d="M12.4 4.6a1.7 1.7 0 0 1 2.4 2.4l-6.3 6.3-3.1.7.7-3.1Z" /></svg>;
    case 'arrange':
      return <svg {...p}><rect x="7.5" y="3" width="5" height="4" rx="1" /><rect x="3" y="13" width="5" height="4" rx="1" /><rect x="12" y="13" width="5" height="4" rx="1" /><path d="M10 7v3M5.5 13v-3h9v3" /></svg>;
    case 'requirement':
      return <svg {...p}><path d="M5.5 3.5h6.5l3 3v10h-9.5z" /><path d="M8 9.5h5M8 12.5h5" /></svg>;
    case 'test':
      return <svg {...p}><rect x="4" y="4" width="12" height="12" rx="2.5" /><path d="m7.2 10.2 2 2 3.8-4.2" /></svg>;
    case 'trace':
      return <svg {...p}><circle cx="4.5" cy="10" r="1.8" /><circle cx="15.5" cy="5.5" r="1.8" /><circle cx="15.5" cy="14.5" r="1.8" /><path d="M6.3 10c4 0 5.2-4.5 7.4-4.5M6.3 10c4 0 5.2 4.5 7.4 4.5" /></svg>;
    case 'concern':
      return <svg {...p}><path d="M5 17V3.5" /><path d="M5 4h9.5l-2 3.5 2 3.5H5" /></svg>;
    case 'decision':
      return <svg {...p}><path d="M10 17v-6.5M10 10.5 5.5 6M10 10.5 14.5 6" /><path d="M5.5 9V6h3M14.5 9V6h-3" /></svg>;
    case 'list':
      return <svg {...p}><path d="M4 6h12M4 10h12M4 14h12" /></svg>;
    case 'diagram':
      return <svg {...p}><rect x="3" y="3.5" width="6" height="5" rx="1" /><rect x="11" y="11.5" width="6" height="5" rx="1" /><path d="M6 8.5v3.5h5" /></svg>;
    case 'item':
      return <svg {...p}><rect x="4" y="4" width="12" height="12" rx="2.5" /></svg>;
    case 'search':
      return <svg {...p}><circle cx="9" cy="9" r="5" /><path d="m13 13 3.5 3.5" /></svg>;
    case 'plus':
      return <svg {...p}><path d="M10 4.5v11M4.5 10h11" /></svg>;
    case 'trash':
      return <svg {...p}><path d="M4.5 6h11M8 6V4.5h4V6M6 6l.7 9.5h6.6L14 6" /></svg>;
    case 'close':
      return <svg {...p}><path d="m5.5 5.5 9 9M14.5 5.5l-9 9" /></svg>;
    case 'up':
      return <svg {...p}><path d="M10 15.5v-11M5.5 9 10 4.5 14.5 9" /></svg>;
    case 'down':
      return <svg {...p}><path d="M10 4.5v11M14.5 11 10 15.5 5.5 11" /></svg>;
    case 'swap':
      return <svg {...p}><path d="M4 7.5h9M10.5 5 13 7.5 10.5 10M16 12.5H7M9.5 10 7 12.5 9.5 15" /></svg>;
    case 'warn':
      return <svg {...p}><path d="M10 3.6 18 16.4H2Z" /><path d="M10 8.4v3.4M10 14.1v.1" /></svg>;
    case 'filter':
      return <svg {...p}><path d="M3.5 5h13l-5 5.6v4.2l-3 1.7v-5.9Z" /></svg>;
    case 'columns':
      return <svg {...p}><rect x="3.5" y="4.5" width="13" height="11" rx="1.6" /><path d="M8 4.5v11M12.5 4.5v11" /></svg>;
    case 'check':
      return <svg {...p} strokeWidth={2.2}><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>;
    case 'asc':
      return <svg {...p}><path d="M10 15V5M6.5 8.5 10 5l3.5 3.5" /></svg>;
    case 'desc':
      return <svg {...p}><path d="M10 5v10M6.5 11.5 10 15l3.5-3.5" /></svg>;
    case 'folder':
      return <svg {...p}><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h3l1.5 2h6.5A1.5 1.5 0 0 1 17 8.5v6A1.5 1.5 0 0 1 15.5 16h-11A1.5 1.5 0 0 1 3 14.5Z" /></svg>;
    case 'mark':
      return <svg {...p} strokeWidth={1.8}><path d="M10 4.2 15.2 10 10 15.8 4.8 10Z" /></svg>;
    default:
      return <svg {...p}><circle cx="10" cy="10" r="6" /></svg>;
  }
}
