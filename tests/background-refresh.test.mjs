import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { initializePerformances } from '../src/performances.js';
import { initializeReservations } from '../src/reservations.js';
import { initializeTimetable } from '../src/timetable.js';
import { defaultPerformance } from '../src/performance-schedule.js';

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const csv = name => new Response('곡명,가수\n' + name + ',테스트', { headers: { 'content-type': 'text/csv' } });

function bind(dom) {
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.location = dom.window.location;
  window.matchMedia = () => ({ matches: true, addEventListener() {} });
  window.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  window.HTMLDialogElement.prototype.close = function() { this.open = false; };
}

test('setlists display cached sheets immediately, update changed data and ignore older responses', async () => {
  const dom = new JSDOM('<nav id="performance-nav"></nav><select id="performance-select"></select><div id="performance-panels"></div>', { url: 'https://example.test/' });
  bind(dom);
  const url = 'https://docs.google.com/spreadsheets/d/test/edit?gid=';
  const waits = [];
  let hold = false;
  globalThis.fetch = async input => {
    if (!hold) return csv('곡 ' + new URL(input).searchParams.get('gid'));
    const wait = deferred(); waits.push(wait); return wait.promise;
  };
  const controller = initializePerformances(() => {});
  controller.render([{ id: 'test', title: '공연', sheets: [{ id: 'one', title: '셋리', sheetUrl: url + '0' }, { id: 'two', title: '리허설', sheetUrl: url + '1' }] }]);
  await controller.show('test', true, 'one');
  const firstRoot = document.querySelector('.setlist-content');
  await controller.show('test', false, 'two');
  hold = true;
  const refresh = controller.show('test', false, 'one');
  assert.equal(document.querySelector('.setlist-content'), firstRoot);
  waits.shift().resolve(csv('곡 0')); await refresh;
  assert.equal(document.querySelector('.setlist-content'), firstRoot);
  const changed = controller.show('test', true, 'one');
  assert.equal(document.querySelector('.setlist-content'), firstRoot);
  waits.shift().resolve(csv('수정된 곡')); await changed;
  const updatedRoot = document.querySelector('.setlist-content');
  assert.notEqual(updatedRoot, firstRoot);
  assert.match(updatedRoot.textContent, /수정된 곡/);
  const older = controller.show('test', true, 'one');
  const newer = controller.show('test', true, 'one');
  const oldWait = waits.shift(), newWait = waits.shift();
  newWait.resolve(csv('최신 곡')); await newer;
  oldWait.resolve(csv('오래된 곡')); await older;
  assert.match(document.querySelector('.setlist-content').textContent, /최신 곡/);
  const failing = controller.show('test', true, 'one');
  waits.shift().reject(new Error('offline')); await failing;
  assert.match(document.querySelector('.setlist-content').textContent, /최신 곡/);
  assert.match(document.querySelector('[role=status]').textContent, /이전 목록/);
  dom.window.close();
});

test('calendar-linked defaults advance after each Korean performance day without changing tab order', async () => {
  const performances = [{ id: 'collaboration', eventId: 'a' }, { id: 'internal', eventId: 'b' }, { id: 'homecoming', eventId: 'c' }, { id: 'regular', eventId: 'd' }, { id: 'clubtour' }];
  const events = [{ id: 'a', date: '2026-11-12' }, { id: 'b', date: '2026-11-20' }, { id: 'c', date: '2026-11-28' }, { id: 'd', date: '2026-12-11' }];
  const at = date => Date.parse(date + 'T00:00:00+09:00');
  assert.equal(defaultPerformance(performances, events, at('2026-11-12')), 'collaboration');
  assert.equal(defaultPerformance(performances, events, at('2026-11-13')), 'internal');
  assert.equal(defaultPerformance(performances, events, at('2026-11-21')), 'homecoming');
  assert.equal(defaultPerformance(performances, events, at('2026-11-29')), 'regular');
  assert.equal(defaultPerformance(performances, events, at('2026-12-12')), 'regular');
  assert.equal(defaultPerformance(performances, events, at('2026-11-13') - 1), 'collaboration');
  const dom = new JSDOM('<nav id="performance-nav"></nav><select id="performance-select"></select><div id="performance-panels"></div>', { url: 'https://example.test/' });
  bind(dom);
  globalThis.fetch = async () => csv('곡');
  const controller = initializePerformances(() => {});
  controller.render(performances.map(item => ({ ...item, title: item.id, sheetUrl: 'https://docs.google.com/spreadsheets/d/test/edit' })), events.map(event => ({...event, date: event.id === 'd' ? '2099-12-11' : '2000-01-01'})));
  await controller.show(undefined, true);
  assert.equal(document.querySelector('#performance-nav [aria-current]').dataset.performance, 'regular');
  assert.deepEqual([...document.querySelectorAll('#performance-nav a')].map(link => link.dataset.performance), performances.map(item => item.id));
  await controller.show('homecoming', false);
  assert.equal(document.querySelector('#performance-nav [aria-current]').dataset.performance, 'homecoming');
  dom.window.close();
});

test('reservation refresh retains visible selections, isolates dates, and removes cancelled cached bookings', async () => {
  const dom = new JSDOM(await readFile(new URL('../index.html', import.meta.url), 'utf8'), { url: 'https://example.test/#room-reservation/list', pretendToBeVisual: true });
  bind(dom);
  const $ = id => document.getElementById(id);
  const row = { id: 'one', starts_at: '2099-12-31T18:00:00+09:00', ends_at: '2099-12-31T19:00:00+09:00', user_name: '검증용', purpose: '합주연습', people: 3, has_password: false };
  let rows = [row], hold = false;
  const waits = [];
  const api = {
    reservationsList: async () => { if (!hold) return rows; const wait = deferred(); waits.push(wait); return wait.promise; },
    fixedReservationsList: async () => [],
    reservationCancel: async () => { rows = []; return 'cancelled'; }
  };
  const controller = initializeReservations(() => api);
  $('reservation-date').value = '2099-12-31';
  controller.show(true, 'list'); controller.connect(); await tick();
  const body = document.querySelector('.timetable-body');
  const cell = body.querySelector('.timetable-slot:not(:disabled)');
  cell.click();
  hold = true;
  $('reservation-refresh').click();
  assert.equal(document.querySelector('.timetable-body'), body);
  assert.equal(cell.getAttribute('aria-pressed'), 'true');
  waits.shift().resolve([...rows]); await tick();
  assert.equal(document.querySelector('.timetable-body'), body);
  assert.equal(cell.getAttribute('aria-pressed'), 'true');
  $('reservation-refresh').click();
  waits.shift().reject(new Error('offline')); await tick();
  assert.equal(document.querySelector('.timetable-body'), body);
  assert.match($('reservation-timetable-status').textContent, /이전 내용/);
  $('reservation-date').value = '2100-01-01'; $('reservation-date').dispatchEvent(new window.Event('change'));
  const otherDay = waits.shift();
  assert.equal(document.querySelector('.timetable-booking'), null);
  $('reservation-date').value = '2099-12-31'; $('reservation-date').dispatchEvent(new window.Event('change'));
  assert.match(document.querySelector('.timetable-booking').textContent, /검증용/);
  waits.shift().resolve([{...row, people: 5}]); await tick();
  otherDay.resolve([]); await tick();
  assert.match(document.querySelector('.timetable-booking-meta').textContent, /5명/);
  document.querySelector('.timetable-booking').click();
  document.querySelector('#reservation-detail .reservation-cancel').click(); await tick();
  assert.equal(document.querySelector('.timetable-booking'), null);
  waits.shift().resolve([]); await tick();
  controller.show(true, 'book');
  assert.equal($('reservation-check-link').hidden, false);
  assert.ok(document.querySelector('.reservation-heading').contains($('reservation-check-link')));
  dom.window.close();
});

test('first timetable position follows the current Korean half-hour and refresh preserves manual scroll', async () => {
  const dom = new JSDOM(await readFile(new URL('../index.html', import.meta.url), 'utf8'), { pretendToBeVisual: true });
  bind(dom);
  const originalNow = Date.now;
  try {
    Date.now = () => Date.parse('2099-12-31T18:40:00+09:00');
    const controller = initializeTimetable(() => {}, () => {});
    controller.render([]);
    const table = document.getElementById('reservation-timetable');
    assert.equal(table.scrollTop, 1110 / 1440 * 1536);
    table.scrollTop = 128;
    controller.render([]);
    assert.equal(table.scrollTop, 128);
    controller.clear();
  } finally { Date.now = originalNow; dom.window.close(); }
});
