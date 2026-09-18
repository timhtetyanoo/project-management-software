const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export function Icon({ name, size = 16 }: { name: string; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 20 20', ...S };
  switch (name) {
    case 'stakeholder':
      return <svg {...p}><circle cx="10" cy="6.5" r="3" /><path d="M4 16.5c0-3 2.7-4.8 6-4.8s6 1.8 6 4.8" /></svg>;
    case 'need':
      return <svg {...p}><circle cx="10" cy="10" r="6.2" /></svg>;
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
      return <svg {...p}><path d="M10 4.5v11M5.5 11 10 15.5 14.5 11" /></svg>;
    case 'swap':
      return <svg {...p}><path d="M4 7.5h9M10.5 5 13 7.5 10.5 10M16 12.5H7M9.5 10 7 12.5 9.5 15" /></svg>;
    case 'folder':
      return <svg {...p}><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h3l1.5 2h6.5A1.5 1.5 0 0 1 17 8.5v6A1.5 1.5 0 0 1 15.5 16h-11A1.5 1.5 0 0 1 3 14.5Z" /></svg>;
    case 'grip':
      return <svg {...p}><circle cx="8" cy="6" r="1" /><circle cx="8" cy="10" r="1" /><circle cx="8" cy="14" r="1" /><circle cx="12" cy="6" r="1" /><circle cx="12" cy="10" r="1" /><circle cx="12" cy="14" r="1" /></svg>;
    case 'mark':
      return <svg {...p} strokeWidth={1.8}><path d="M10 4.2 15.2 10 10 15.8 4.8 10Z" /></svg>;
    default:
      return <svg {...p}><circle cx="10" cy="10" r="6" /></svg>;
  }
}
