function dates(ms: number) {
  const d = new Date(ms);
  if (!Number.isFinite(d.valueOf())) throw Error();
  return [
    d.toISOString().replace('T', ' ').replace('Z', ' UTC'),
    new Date(ms + 32400000).toISOString().replace('T', ' ').replace('Z', ' JST'),
  ];
}

export function epoch(text: string) {
  let value: number;
  if (/^-?\d{1,13}(ms|s)?$/.test(text)) {
    const number = text.replace(/m?s$/, '');
    value = Number(number) * (text.endsWith('ms') || (!text.endsWith('s') && number.replace('-', '').length > 10) ? 1 : 1000);
  } else {
    const match = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?)(Z|[+-]\d\d:\d\d)$/.exec(text);
    if (!match || new Date(match[1]).toISOString().slice(0, 10) !== match[1]) throw Error();
    value = Date.parse(match[1] + 'T' + match[2] + match[3]);
  }
  return [...dates(value), 'Unix · ' + value / 1000 + ' s', 'Unix · ' + value + ' ms'];
}

function field(text: string, min: number, max: number) {
  const values = new Set<number>();
  for (const term of text.split(',')) {
    const m = /^(\*|\d{1,2})(?:-(\d{1,2}))?(?:\/(\d{1,2}))?$/.exec(term);
    if (!m || (m[1] === '*' && m[2])) throw Error();
    const start = m[1] === '*' ? min : Number(m[1]),
      end = m[2] ? Number(m[2]) : m[1] === '*' || m[3] ? max : start,
      step = Number(m[3] ?? 1);
    if (start < min || end > max || start > end || !step) throw Error();
    for (let n = start; n <= end; n += step) values.add(n);
  }
  return [...values].sort((a, b) => a - b);
}
export function schedule(text: string, ja: boolean, now = Date.now()) {
  const parts = text.split(/\s+/);
  if (parts.length !== 5 || text.length > 200) throw Error();
  const [minutes, hours, days, months, week] = parts.map((p, i) => field(p, [0, 0, 1, 1, 0][i], [59, 23, 31, 12, 7][i]));
  const either = ![parts[2], parts[4]].some((p) => p.startsWith('*'));
  const fields = ja ? ['分', '時', '日', '月', '曜日'] : ['Minute', 'Hour', 'Day', 'Month', 'Weekday'];
  const names = ja ? '日月火水木金土'.split('') : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const description = parts
    .map((p, i) => fields[i] + ' ' + (p === '*' ? (ja ? 'すべて' : 'any') : i === 4 ? week.map((d) => names[d % 7]).join(', ') : p))
    .join(' · ');
  const rows = [description, 'UTC · ' + (ja ? '日と曜日の条件は' : 'Day and weekday ') + (either ? 'OR' : 'AND')];
  for (let day = Math.floor(now / 86400000) * 86400000; day < now + 366 * 40 * 86400000; day += 86400000) {
    const date = new Date(day),
      weekday = date.getUTCDay();
    if (!months.includes(date.getUTCMonth() + 1)) continue;
    const d = days.includes(date.getUTCDate()),
      w = week.includes(weekday) || (weekday === 0 && week.includes(7));
    if (!(either ? d || w : d && w)) continue;
    for (const h of hours)
      for (const m of minutes) {
        const ms = day + h * 3600000 + m * 60000;
        if (ms > now) rows.push(dates(ms).join('  /  '));
        if (rows.length === 7) return rows;
      }
  }
  throw Error();
}
