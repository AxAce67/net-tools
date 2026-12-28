import type { Ok, Tone } from '../verdicts.ts';

// An answer as text for a terminal: the verdict, then findings and tables.

export type Line = { ok?: Ok; label?: string; value: string | string[]; hint?: string | null };
export type Block = { title?: string; lines?: Line[]; /** Rows of columns, aligned. */ rows?: string[][] };
export type Page = { tone?: Tone; headline: string; note?: string | string[] | null; blocks: (Block | null | false)[]; foot?: string | null };

const CODES = { bold: '1', dim: '2', red: '31', green: '32', yellow: '33', blue: '34' };
type Style = keyof typeof CODES;

const MARKS = { good: ['✓', 'green'], warn: ['!', 'yellow'], bad: ['✗', 'red'], info: ['·', 'dim'] } as const;
const markOf = (ok: Ok): readonly [string, Style] => MARKS[ok === true ? 'good' : ok === null ? 'warn' : ok === false ? 'bad' : 'info'];

/** Values come from other people's servers: without their control characters they cannot steer the terminal. */
export const clean = (text: string) => text.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ');

const WIDE = /[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/;
/** Columns a text takes: Japanese characters take two. */
export const widthOf = (text: string) => [...text].reduce((n, char) => n + (WIDE.test(char) ? 2 : 1), 0);
const pad = (text: string, width: number) => text + ' '.repeat(Math.max(0, width - widthOf(text)));

const LABEL_MAX = 34;

export function print(page: Page, { colour, title, link }: { colour: boolean; title: string; link: string }): string {
  const paint = (text: string, ...styles: Style[]) => (colour && text ? `\x1b[${styles.map((s) => CODES[s]).join(';')}m${text}\x1b[0m` : text);
  const out: string[] = ['', paint(clean(title), 'dim'), ''];

  const tone = page.tone && page.tone !== 'neutral' ? MARKS[page.tone] : null;
  const headline = clean(page.headline);
  out.push(tone ? `${paint(tone[0], 'bold', tone[1])} ${paint(headline, 'bold', tone[1])}` : paint(headline, 'bold'));
  for (const note of [page.note ?? []].flat()) out.push(`${tone ? '  ' : ''}${clean(note)}`);

  for (const block of page.blocks) {
    if (!block || !(block.lines?.length || block.rows?.length)) continue;
    out.push('');
    if (block.title) out.push(paint(clean(block.title), 'bold', 'blue'));
    const lines = block.lines ?? [];
    const width = Math.min(LABEL_MAX, Math.max(0, ...lines.map((line) => widthOf(clean(line.label ?? '')))));
    const marked = lines.some((line) => line.ok !== undefined);
    for (const line of lines) {
      const mark = marked ? (line.ok === undefined ? '  ' : `${paint(...markOf(line.ok))} `) : '';
      const indent = ' '.repeat(2 + (marked ? 2 : 0) + (width ? width + 2 : 0));
      const [first = '', ...rest] = [line.value].flat().map(clean);
      const label = clean(line.label ?? '');
      const head = `  ${mark}${width ? `${paint(pad(label, width), 'dim')}  ` : ''}`;
      // A label too long for its column gets a line of its own.
      if (widthOf(label) > width) out.push(head.trimEnd(), `${indent}${first}`);
      else out.push(`${head}${first}`);
      for (const value of rest) out.push(`${indent}${value}`);
      if (line.hint) out.push(`${indent}${paint(clean(line.hint), 'dim')}`);
    }
    const rows = (block.rows ?? []).map((row) => row.map(clean));
    const widths = rows.reduce<number[]>((max, row) => row.map((cell, i) => Math.max(max[i] ?? 0, widthOf(cell))), []);
    for (const row of rows) out.push(`  ${row.map((cell, i) => (i === row.length - 1 ? cell : pad(cell, widths[i]))).join('  ')}`.trimEnd());
  }

  out.push('');
  if (page.foot) out.push(paint(clean(page.foot), 'dim'));
  out.push(paint(link, 'dim'), '');
  return out.join('\n');
}
