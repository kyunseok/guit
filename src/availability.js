const STEP = 30 * 60000;
const DAY = 86400000;

export function availableSlots(rows, range, now = Date.now()) {
  const from = Date.parse(range.from), to = Date.parse(range.to);
  const occupied = rows.map(row => [Date.parse(row.starts_at), Date.parse(row.ends_at)]);
  const slots = [];
  for (let midnight = from; midnight < to; midnight += DAY) {
    for (let start = midnight; start + STEP <= Math.min(midnight + DAY, to); start += STEP) {
      const end = start + STEP;
      if (start <= now || occupied.some(([a, b]) => start < b && end > a)) continue;
      slots.push({ starts_at: new Date(start).toISOString(), ends_at: new Date(end).toISOString() });
    }
  }
  return slots;
}

export function selectedInterval(slots, anchor, target) {
  if (!slots.has(anchor)) return null;
  const direction = target < anchor ? -1 : 1;
  let edge = anchor;
  for (let count = 1; count < 4 && edge !== target; count++) {
    const next = edge + direction;
    if (!slots.has(next)) break;
    edge = next;
  }
  return { start: Math.min(anchor, edge), end: Math.max(anchor, edge) + 1 };
}
