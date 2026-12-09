/** Clock time in the viewer's zone, e.g. "9:49 PM". */
export function clockTime(t: number): string {
  return new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
