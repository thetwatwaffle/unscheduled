/** Character select paging. No Phaser here. */

/** How many cards fit: a grid on wide screens, a short stack of rows on phones. */
export function selectLayout(width: number, height: number, count: number): { wide: boolean; cols: number; rows: number; perPage: number; pages: number; cardW: number; cardH: number } {
  const wide = width >= 720;
  const availH = Math.max(120, height - 62 - 96);
  const gap = 10;
  if (wide) {
    const cols = Math.max(1, Math.min(6, Math.floor((width - 40 + gap) / (176 + gap))));
    const rows = Math.max(1, Math.min(Math.ceil(count / cols), Math.floor((availH + gap) / (250 + gap))));
    const cardW = Math.min(220, (width - 40 - gap * (cols - 1)) / cols);
    const cardH = Math.min(300, (availH - gap * (rows - 1)) / rows);
    return { wide, cols, rows, perPage: cols * rows, pages: Math.ceil(count / (cols * rows)), cardW, cardH };
  }
  const rows = Math.max(1, Math.floor((availH + gap) / (112 + gap)));
  const cardH = Math.min(150, (availH - gap * (rows - 1)) / rows);
  return { wide, cols: 1, rows, perPage: rows, pages: Math.ceil(count / rows), cardW: width - 28, cardH };
}
