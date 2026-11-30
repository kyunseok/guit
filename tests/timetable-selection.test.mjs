import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { initializeTimetable } from '../src/timetable.js';

const at = time => '2099-12-31T' + time + ':00+09:00';

test('mouse and touch drags select half hours without submitting, preserve details, and clear on refresh', async () => {
  const dom = new JSDOM(await readFile(new URL('../index.html', import.meta.url), 'utf8'), { pretendToBeVisual: true });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  window.matchMedia = () => ({ matches: true, addEventListener() {} });
  const $ = id => document.getElementById(id);
  const booked = [], opened = [];
  const timetable = initializeTimetable(() => {}, row => opened.push(row), () => true, row => booked.push(row));
  $('reservation-date').value = '2099-12-31';
  const rows = [{ id: 'fixed', starts_at: at('20:00'), ends_at: at('21:00'), user_name: '기타교실 1조', purpose: '기타교실', people: 6, is_fixed: true }];
  timetable.render(rows);
  const column = document.querySelector('.timetable-day');
  column.getBoundingClientRect = () => ({ top: 0, height: 1536 });
  const cells = [...column.querySelectorAll('.timetable-slot')];
  const fire = (node, type, index, pointerType = 'mouse') => {
    const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, clientY: index * 32 + 16, button: 0 });
    Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true }, pointerType: { value: pointerType } });
    node.dispatchEvent(event);
  };
  const drag = (a, b, type = 'mouse') => {
    fire(cells[a], 'pointerdown', a, type);
    fire(column, 'pointermove', b, type);
    fire(column, 'pointerup', b, type);
  };
  assert.equal(cells.length, 48);
  assert.ok(cells.every(cell => cell.textContent === ''));
  assert.equal(document.querySelector('.timetable-booking').textContent, '기타교실 1조');
  assert.equal(cells[40].disabled, true);
  drag(37, 38);
  assert.equal(booked.length, 0);
  assert.match($('timetable-selection-status').textContent, /18:30 시작 · 60분/);
  document.querySelector('.timetable-book-desktop').click();
  assert.deepEqual(booked.pop(), { starts_at: new Date(at('18:30')).toISOString(), ends_at: new Date(at('19:30')).toISOString() });
  drag(38, 37, 'touch');
  document.querySelector('.timetable-book-mobile').click();
  assert.deepEqual(booked.pop(), { starts_at: new Date(at('18:30')).toISOString(), ends_at: new Date(at('19:30')).toISOString() });
  drag(37, 45);
  assert.match($('timetable-selection-status').textContent, /90분/);
  drag(28, 38);
  assert.match($('timetable-selection-status').textContent, /120분/);
  fire(cells[37], 'pointerdown', 37, 'touch');
  fire(column, 'pointercancel', 38, 'touch');
  assert.equal($('timetable-selection-actions').hidden, true);
  assert.equal(column.querySelector('.timetable-selection'), null);
  cells[37].click();
  cells[37].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }));
  assert.match($('timetable-selection-status').textContent, /60분/);
  cells[38].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal($('timetable-selection-actions').hidden, true);
  document.querySelector('.timetable-booking').click();
  assert.equal(opened[0], rows[0]);
  drag(47, 47);
  document.querySelector('.timetable-book-mobile').click();
  assert.equal(booked.pop().ends_at, new Date('2100-01-01T00:00:00+09:00').toISOString());
  const originalNow = Date.now;
  try {
    drag(37, 38);
    Date.now = () => Date.parse(at('18:31'));
    document.querySelector('.timetable-book-desktop').click();
    assert.equal(booked.length, 0);
    assert.match($('timetable-selection-status').textContent, /지났습니다/);
  } finally { Date.now = originalNow; }
  drag(37, 38);
  timetable.clear();
  assert.equal($('timetable-selection-actions').hidden, true);
  assert.equal($('reservation-timetable').children.length, 0);
  timetable.render([...rows, { starts_at: at('18:30'), ends_at: at('19:30'), purpose: '합주연습', people: 2 }]);
  assert.equal(document.querySelector('[data-slot="37"]').disabled, true);
  timetable.clear();
  dom.window.close();
});
