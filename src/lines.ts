/** 생각 덩어리를 가사처럼 한 줄씩 보여 줄 문장으로 나눈다. lead는 문단의 첫 문장(쏟아진 글을 줄일 때 남긴다). */
export function sentences(text: string): { text: string; lead: boolean }[] {
  return text.split(/\n+/).flatMap((l) =>
    join(l.replace(/^\s*(#{1,6}|[-*•])\s+/, "").replace(/\*\*/g, "").split(/(?<=[.!?。…][)"'”’`]?)\s+(?=\S)/).map((s) => s.trim()).filter(Boolean)).map((s, i) => ({ text: s, lead: i === 0 })));
}

/** 쏟아진 줄 가운데 남길 줄의 번호. 문단 첫 문장만 두되, 뒤에서부터 정해진 글자 수까지만. 한 일과 보낸 글은 늘 남긴다. */
export function keep(lines: { kind: string; text: string; lead: boolean }[], chars: number, perLine: number): Set<number> {
  const out = new Set<number>();
  let used = 0, last = true;
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!;
    if (l.kind !== "thought") { out.add(i); continue; }
    // 맨 마지막 문장은 지금 생각이므로 문단 첫 문장이 아니어도 남긴다.
    if (!last && !l.lead) continue;
    const cost = Math.min(2, Math.ceil(l.text.length / perLine)) * perLine;
    if (!last && used + cost > chars) continue;
    used += cost; last = false; out.add(i);
  }
  // 문단이 적어 자리가 남으면 최근 문장부터 채운다.
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!, cost = Math.min(2, Math.ceil(l.text.length / perLine)) * perLine;
    if (out.has(i) || used + cost > chars) continue;
    used += cost; out.add(i);
  }
  return out;
}

/** "Good." 같은 짧은 말은 앞 문장에 붙여 한 줄을 통째로 쓰지 않게 한다. */
const join = (parts: string[]) =>
  parts.reduce<string[]>((out, s) => {
    const prev = out[out.length - 1];
    if (prev !== undefined && (s.length < 24 || prev.length < 24) && prev.length + s.length < 160) out[out.length - 1] = `${prev} ${s}`;
    else out.push(s);
    return out;
  }, []);

/** 한 줄을 띄워 둘 시간. 밀린 줄이 많으면 짧아져 따라잡는다. */
export function dwell(line: string, waiting: number, finished: boolean): number {
  if (finished) return 120;
  const ms = Math.min(4200, Math.max(900, line.length * 38));
  return waiting > 12 ? 150 : waiting > 5 ? ms * 0.35 : waiting > 2 ? ms * 0.6 : ms;
}

/** take()가 같은 자리의 줄을 바꿔 넣은 뒤 맨 아래로 갈지. 따라가던 중(follow)은 줄이 길어지기 전에 잰 값을 받는다. 위로 올려 읽는 중이면 그대로 둔다. */
export const stick = (follow: boolean, replaced: boolean) => follow && replaced;

/** 펼친 줄의 원문이 늦게 와서 줄이 길어진 뒤 맨 아래로 갈지. held는 take()가 높이를 잡아 둔 줄, byHand는 사람이 방금 눌러 펼친 줄. 다시 그려진 줄(redraw)도 따라가던 중이면 내려간다. */
export const sink = (follow: boolean, held: boolean, byHand: boolean) => follow && (held || !byHand);
