import { availableSlots, selectedInterval } from './availability.js';

const STEP = 30 * 60000;
const clock = minutes => String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
const dateLabel = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'short' });

export function initializeTimeSelection(table, range, rows, onBook) {
  const host = document.getElementById('timetable-selection-actions');
  const status = document.getElementById('timetable-selection-status');
  const events = new window.AbortController();
  const listen = (node, type, callback) => node.addEventListener(type, callback, { signal: events.signal });
  const columns = [...table.querySelectorAll('.timetable-day')];
  const states = [];
  let selection = null, pointer = null, scrollFrame = null;
  const overlay = document.createElement('div');
  overlay.className = 'timetable-selection';
  const duration = document.createElement('span');
  duration.className = 'timetable-selection-duration';
  const mobileBook = bookingButton('timetable-book-mobile');
  overlay.append(duration, mobileBook);
  const label = document.createElement('p');
  const desktopBook = bookingButton('timetable-book-desktop');
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'timetable-selection-clear';
  clear.textContent = '선택 해제';
  host.replaceChildren(label, desktopBook, clear);
  host.hidden = true;

  function bookingButton(className) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'timetable-book-selection ' + className;
    button.textContent = '예약하기';
    listen(button, 'click', () => {
      if (!selection) return;
      const row = selectionRow();
      const available = new Set(availableSlots(rows, range).map(slot => slot.starts_at));
      for (let time = Date.parse(row.starts_at); time < Date.parse(row.ends_at); time += STEP) {
        if (!available.has(new Date(time).toISOString())) {
          reset();
          status.textContent = '선택한 시간이 지났습니다. 다른 시간을 선택해 주세요.';
          return;
        }
      }
      onBook(row);
    });
    return button;
  }

  function selectionRow() {
    return {
      starts_at: new Date(selection.state.midnight + selection.start * STEP).toISOString(),
      ends_at: new Date(selection.state.midnight + selection.end * STEP).toISOString()
    };
  }

  function reset() {
    releasePointer();
    selection = null;
    overlay.remove();
    host.hidden = true;
    status.textContent = '';
    for (const button of table.querySelectorAll('.timetable-slot[aria-pressed="true"]')) button.setAttribute('aria-pressed', 'false');
  }

  function positionActions() {
    if (!selection) return;
    const area = table.getBoundingClientRect();
    const selected = overlay.getBoundingClientRect();
    const top = Math.max(12, Math.min(selected.top - area.top, area.height - host.offsetHeight - 12));
    host.style.top = top + 'px';
  }

  function select(state, anchor, target) {
    const interval = selectedInterval(state.free, anchor, target);
    if (!interval) return;
    if (selection?.state === state && selection.anchor === anchor && selection.start === interval.start && selection.end === interval.end) return;
    selection = { state, anchor, ...interval };
    for (const entry of states) {
      for (const button of entry.buttons) {
        const index = Number(button.dataset.slot);
        button.setAttribute('aria-pressed', String(entry === state && index >= interval.start && index < interval.end));
      }
    }
    overlay.style.top = interval.start / 48 * 100 + '%';
    overlay.style.height = (interval.end - interval.start) / 48 * 100 + '%';
    state.column.append(overlay);
    const minutes = (interval.end - interval.start) * 30;
    duration.textContent = minutes + '분';
    const description = dateLabel.format(new Date(state.midnight)) + ' · ' + clock(interval.start * 30) + ' 시작 · ' + minutes + '분';
    label.textContent = description;
    status.textContent = description;
    for (const button of [mobileBook, desktopBook]) button.setAttribute('aria-label', description + ' 예약하기');
    host.hidden = false;
    positionActions();
  }

  function releasePointer() {
    window.cancelAnimationFrame(scrollFrame);
    scrollFrame = null;
    if (!pointer) return;
    const { state, id } = pointer;
    pointer = null;
    if (state.column.hasPointerCapture?.(id)) state.column.releasePointerCapture(id);
  }

  function slotAt(state, y) {
    const rect = state.column.getBoundingClientRect();
    return Math.max(0, Math.min(47, Math.floor((y - rect.top) / rect.height * 48)));
  }

  function movePointer(event) {
    if (!pointer || event.pointerId !== pointer.id) return;
    pointer.y = event.clientY;
    select(pointer.state, pointer.anchor, slotAt(pointer.state, pointer.y));
  }

  function autoScroll() {
    if (!pointer) return;
    const rect = table.getBoundingClientRect();
    const top = rect.top + (table.querySelector('.timetable-header')?.offsetHeight || 40);
    let delta = 0;
    if (pointer.y < top + 24) delta = -8;
    else if (pointer.y > rect.bottom - 24) delta = 8;
    const before = table.scrollTop;
    table.scrollTop += delta;
    if (before !== table.scrollTop) select(pointer.state, pointer.anchor, slotAt(pointer.state, pointer.y));
    scrollFrame = window.requestAnimationFrame(autoScroll);
  }

  function keyboard(event, state, button) {
    const index = Number(button.dataset.slot);
    if (event.key === 'Escape') { reset(); return; }
    if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const next = index + (event.key === 'ArrowUp' ? -1 : 1);
    if (!state.free.has(next)) return;
    for (const item of state.buttons) item.tabIndex = -1;
    state.buttons[next].tabIndex = 0;
    state.buttons[next].focus({ preventScroll: true });
    state.buttons[next].scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (event.shiftKey) select(state, selection?.state === state ? selection.anchor : index, next);
  }

  function createColumn(column) {
    const state = { column, midnight: Number(column.dataset.midnight), free: new Set(), buttons: [] };
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < 48; index++) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'timetable-slot';
      button.dataset.slot = String(index);
      button.style.top = index / 48 * 100 + '%';
      button.style.height = 100 / 48 + '%';
      button.tabIndex = -1;
      button.setAttribute('aria-label', dateLabel.format(new Date(state.midnight)) + ' ' + clock(index * 30) + '부터 30분 선택');
      button.setAttribute('aria-pressed', 'false');
      listen(button, 'click', event => { if (event.detail === 0) select(state, index, index); });
      listen(button, 'keydown', event => keyboard(event, state, button));
      state.buttons.push(button);
      fragment.append(button);
    }
    column.prepend(fragment);
    listen(column, 'pointerdown', event => {
      const button = event.target.closest('.timetable-slot');
      if (!button || button.disabled || event.button !== 0 || event.isPrimary === false) return;
      event.preventDefault();
      releasePointer();
      const anchor = Number(button.dataset.slot);
      for (const item of state.buttons) item.tabIndex = -1;
      button.tabIndex = 0;
      button.focus({ preventScroll: true });
      pointer = { state, anchor, id: event.pointerId, y: event.clientY };
      column.setPointerCapture?.(event.pointerId);
      select(state, anchor, anchor);
      scrollFrame = window.requestAnimationFrame(autoScroll);
    });
    listen(column, 'pointermove', movePointer);
    listen(column, 'pointerup', event => {
      if (pointer?.id !== event.pointerId) return;
      movePointer(event);
      releasePointer();
    });
    listen(column, 'pointercancel', reset);
    listen(column, 'lostpointercapture', () => { if (pointer?.state === state) reset(); });
    return state;
  }

  states.push(...columns.map(createColumn));
  function update() {
    const free = new Set(availableSlots(rows, range).map(slot => Date.parse(slot.starts_at)));
    for (const state of states) {
      state.free = new Set();
      for (const [index, button] of state.buttons.entries()) {
        button.disabled = !free.has(state.midnight + index * STEP);
        if (!button.disabled) state.free.add(index);
      }
      if (!state.buttons.some(button => !button.disabled && button.tabIndex === 0)) {
        for (const button of state.buttons) button.tabIndex = -1;
        const first = state.buttons.find(button => !button.disabled);
        if (first) first.tabIndex = 0;
      }
    }
    if (selection) {
      for (let index = selection.start; index < selection.end; index++) {
        if (!selection.state.free.has(index)) { reset(); break; }
      }
    }
  }
  listen(clear, 'click', reset);
  listen(table, 'keydown', event => { if (event.key === 'Escape') reset(); });
  listen(table, 'scroll', positionActions);
  listen(window, 'resize', positionActions);
  update();
  return {
    update,
    reset,
    destroy() { reset(); events.abort(); host.replaceChildren(); }
  };
}
