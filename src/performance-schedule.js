import { validDate } from './calendar-rules.js';

export function defaultPerformance(performances, events, now = Date.now()) {
  const today = new Date(now + 9 * 3600000).toISOString().slice(0, 10);
  const dated = performances.flatMap(performance => events
    .filter(event => event.id === performance.eventId && validDate(event.date))
    .map(event => ({ id: performance.id, date: event.date })))
    .sort((a, b) => a.date.localeCompare(b.date));
  return dated.find(event => event.date >= today)?.id || dated.at(-1)?.id || performances[0]?.id;
}
