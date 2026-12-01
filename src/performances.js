import { $, element } from "./ui.js";
import { renderSetlist } from "./setlist-view.js";
import { fetchSetlist } from "./setlists.js";
import { defaultPerformance } from "./performance-schedule.js";

export function initializePerformances(openFeedback, getApi = () => null) {
  const performanceState = new Map();
  let activePerformance = "";
  let navigationRequest = 0;
  let calendarEvents = [];

  function renderPerformances(performances, events = []) {
    calendarEvents = Array.isArray(events) ? events : [];
    $("performance-select").addEventListener("change", event => { location.hash = "performances/" + event.target.value; });
    for (const performance of performances) {
      if (!/^[a-z-]+$/.test(performance.id)) continue;
      const link = element("a", performance.title);
      link.href = "#performances/" + performance.id;
      link.dataset.performance = performance.id;
      $("performance-nav").append(link);
      const option = element("option", performance.title);
      option.value = performance.id;
      $("performance-select").append(option);
      const panel = element("section", undefined, "performance-panel");
      panel.id = "performance-" + performance.id;
      panel.hidden = true;
      const title = element("h2", performance.title);
      title.id = panel.id + "-title";
      panel.setAttribute("aria-labelledby", title.id);
      const heading = element("div", undefined, "performance-heading");
      heading.append(title);
      panel.append(heading);
      const sheets = performance.sheets?.length
        ? performance.sheets.filter(sheet => /^[a-z0-9-]+$/.test(sheet.id))
        : [{ id: "default", title: performance.title, sheetUrl: performance.sheetUrl, headerRow: performance.headerRow, songColumn: performance.songColumn }];
      const source = element("a", "원본 스프레드시트 열기", "setlist-source");
      source.target = "_blank";
      source.rel = "noopener noreferrer";
      source.hidden = true;
      heading.append(source);
      const sheetNav = element("nav", undefined, "sheet-tabs");
      sheetNav.setAttribute("aria-label", performance.title + " 시트 선택");
      const status = element("div");
      status.setAttribute("role", "status");
      const data = element("div");
      panel.append(sheetNav, status, data);
      $("performance-panels").append(panel);
      performanceState.set(performance.id, { ...performance, panel, source, sheetNav, sheets, configuredSheets: sheets, documentUrl: performance.sheetUrl || sheets[0]?.sheetUrl, status, data, selectedSheet: "", cache: new Map(), catalogRequest: 0 });
    }
  }

  function renderSheetTabs(item) {
    item.sheetNav.replaceChildren();
    item.sheetNav.hidden = item.sheets.length < 2;
    for (const sheet of item.sheets) {
      const tab = element("a", sheet.title);
      tab.href = "#performances/" + item.id + "/" + sheet.id;
      tab.dataset.sheet = sheet.id;
      item.sheetNav.append(tab);
    }
  }

  async function discoverSheets(item) {
    const api = getApi();
    if (!api || !item.documentUrl) return;
    const documentId = new URL(item.documentUrl).pathname.match(/\/d\/([A-Za-z0-9_-]+)/)?.[1];
    const request = ++item.catalogRequest;
    try {
      const discovered = await api.sheetsList(documentId);
      if (request !== item.catalogRequest) return;
      item.sheets = discovered.map(sheet => {
        const configured = item.configuredSheets.find(entry => {
          const url = new URL(entry.sheetUrl);
          return (url.searchParams.get("gid") || new URLSearchParams(url.hash.slice(1)).get("gid") || "0") === sheet.gid;
        });
        return { ...configured, id: configured?.id || "gid-" + sheet.gid, title: sheet.title, sheetUrl: "https://docs.google.com/spreadsheets/d/" + documentId + "/edit?gid=" + sheet.gid };
      });
      item.catalogWarning = "";
    } catch {
      if (request !== item.catalogRequest) return;
      item.catalogWarning = "시트 목록을 갱신하지 못해 이전 목록을 표시합니다. 공연 탭을 다시 열어 주세요.";
    }
  }

  function sheetKey(sheet) {
    return JSON.stringify([sheet.sheetUrl, sheet.headerRow, sheet.songColumn, sheet.feedbackSheetUrl, sheet.title]);
  }

  function selectSheet(item, sheet) {
    renderSheetTabs(item);
    item.selectedSheet = sheet?.id || '';
    item.selectedKey = sheet ? sheetKey(sheet) : '';
    item.source.hidden = !sheet?.sheetUrl;
    if (sheet?.sheetUrl) item.source.href = sheet.sheetUrl;
    for (const tab of item.sheetNav.querySelectorAll('a')) {
      if (tab.dataset.sheet === sheet?.id) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
    const cached = item.cache.get(item.selectedKey);
    if (cached?.root) displayCached(item, cached);
    else {
      item.data.replaceChildren();
      item.status.replaceChildren(element('p', cached?.error || (sheet?.sheetUrl ? '셋리스트를 불러오는 중입니다.' : '시트 목록을 불러오는 중입니다.'), cached?.error ? 'notice error' : 'muted'));
    }
  }

  function displayCached(item, cached) {
    if (item.data.firstChild !== cached.root) item.data.replaceChildren(cached.root);
    item.status.replaceChildren();
    if (item.catalogWarning) item.status.append(element('p', item.catalogWarning, 'notice warning'));
    if (cached.error) item.status.append(element('p', cached.error, 'notice error'));
    if (!cached.count) item.status.append(element('p', '아직 입력된 셋리스트가 없습니다.', 'muted'));
  }

  async function showPerformance(requested, entering = false, requestedSheet) {
    const navigation = ++navigationRequest;
    const id = performanceState.has(requested) ? requested : defaultPerformance([...performanceState.values()], calendarEvents);
    for (const [key, item] of performanceState) item.panel.hidden = key !== id;
    for (const link of $('performance-nav').querySelectorAll('a')) {
      if (link.dataset.performance === id) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    const item = performanceState.get(id);
    if (!item) return;
    $('performance-select').value = id;
    item.requestedSheet = requestedSheet;
    const changedPerformance = activePerformance !== id;
    activePerformance = id;
    const initialSheet = requestedSheet ? item.sheets.find(sheet => sheet.id === requestedSheet) : item.sheets[0];
    selectSheet(item, initialSheet);
    let loading = initialSheet?.sheetUrl ? loadSetlist(item, initialSheet) : Promise.resolve();
    if (entering || changedPerformance || !item.sheetsChecked) {
      await discoverSheets(item);
      item.sheetsChecked = true;
      if (navigation !== navigationRequest) return;
    }
    const sheet = item.sheets.find(sheet => sheet.id === requestedSheet) || item.sheets[0];
    if (sheet && (!initialSheet || sheetKey(sheet) !== sheetKey(initialSheet))) {
      selectSheet(item, sheet);
      loading = loadSetlist(item, sheet);
    } else if (sheet) selectSheet(item, sheet);
    if (!sheet?.sheetUrl) item.status.replaceChildren(element('p', '셋리스트가 아직 등록되지 않았습니다.', 'notice'));
    await loading;
  }

  async function loadSetlist(item, sheet) {
    const key = sheetKey(sheet);
    const cached = item.cache.get(key) || { request: 0 };
    item.cache.set(key, cached);
    const request = ++cached.request;
    cached.error = null;
    try {
      const result = await fetchSetlist(sheet.sheetUrl, sheet.headerRow);
      if (request !== cached.request) return;
      const signature = JSON.stringify(result);
      if (!cached.root || signature !== cached.signature) {
        const rendered = renderSetlist(result, {
          songColumn: sheet.songColumn ?? result.songColumn ?? 1,
          feedbackTitle: item.title + ' · ' + sheet.title,
          sheetUrl: sheet.feedbackSheetUrl || sheet.sheetUrl
        }, openFeedback);
        Object.assign(cached, { root: rendered.root, count: rendered.count, signature });
      }
      if (activePerformance === item.id && item.selectedKey === key) displayCached(item, cached);
    } catch {
      if (request !== cached.request || activePerformance !== item.id || item.selectedKey !== key) return;
      cached.error = cached.root
        ? '최신 내용을 불러오지 못해 이전 목록을 표시합니다. 탭을 다시 열거나 원본 스프레드시트를 확인해 주세요.'
        : '셋리스트를 불러오지 못했습니다. 탭을 다시 열거나 원본 스프레드시트를 확인해 주세요.';
      item.status.replaceChildren(element('p', cached.error, 'notice error'));
    }
  }

  return { render: renderPerformances, show: showPerformance, connect: () => { if (activePerformance) void showPerformance(activePerformance, true, performanceState.get(activePerformance)?.requestedSheet); } };
}
