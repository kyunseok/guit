export function initializeReservationTimeInputs() {
  const pickers = ['start', 'end'].map(name => {
    const input = document.getElementById('reservation-' + name);
    const hour = document.getElementById(input.id + '-hour');
    const minute = document.getElementById(input.id + '-minute');
    for (const [select, count, step, unit] of [[hour, 24, 1, '시'], [minute, 6, 10, '분']]) {
      for (let index = 0; index < count; index++) {
        const option = document.createElement('option');
        option.value = String(index * step).padStart(2, '0');
        option.textContent = option.value + ' ' + unit;
        select.append(option);
      }
      select.addEventListener('change', () => {
        input.value = hour.value + ':' + minute.value;
        input.dispatchEvent(new window.Event('change', { bubbles: true }));
      });
    }
    return { input, hour, minute };
  });
  return () => {
    for (const { input, hour, minute } of pickers) {
      const [h, m] = input.value.split(':');
      hour.value = h || '00';
      minute.value = m || '00';
    }
  };
}
