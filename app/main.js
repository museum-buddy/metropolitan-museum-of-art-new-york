import { readJson, loadGuide, localPath, externalUrl, validSlug, course, progress, searchStops, completionKey, askText, askUrl, resetGuideProgress } from './engine.js';

const main = document.querySelector('main');
const header = document.querySelector('.site-header');
let catalog = [], active, mode, completed, current, currentPart, renderId = 0;
const cache = new Map();
let printDetails = [];
window.addEventListener('beforeprint', () => {
  printDetails = [...document.querySelectorAll('details')].map(node => [node, node.open]);
  printDetails.forEach(([node]) => { node.open = true; });
});
window.addEventListener('afterprint', () => {
  printDetails.forEach(([node, open]) => { node.open = open; });
  printDetails = [];
});
function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined && text !== null) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
}
function add(parent, ...children) { parent.append(...children.filter(Boolean)); return parent; }
function link(text, url) {
  const safe = externalUrl(url);
  if (!safe) return el('span', text);
  const a = el('a', text); a.href = safe; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a;
}
function internal(text, hash) { const a = el('a', text); a.href = hash; return a; }
function button(text, fn, cls) { const b = el('button', text, cls); b.type = 'button'; b.addEventListener('click', fn); return b; }
function section(title, text, cls) { const s = el('section', null, cls); add(s, el('h2', title)); if (text) add(s, el('p', text)); return s; }
function details(title, ...children) { return add(el('details'), el('summary', title), ...children); }
function textLink(text, url) { const a = link(text, url); a.classList.add('text-link'); return a; }
function readStorage(key) { try { return localStorage.getItem(key); } catch { return null; } }
function save(key, value) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}
const partRoute = id => `#/guides/${active.entry.slug}/parts/${encodeURIComponent(id)}`;
const partName = p => p.title.split(/\s*[—–]\s*/)[0];
const partOf = s => active.data.parts.find(p => p.id === s.part);
const route = (id = '') => `#/guides/${active.entry.slug}${id ? `/stops/${encodeURIComponent(id)}` : ''}`;
function navigate(id) { location.hash = route(id); }
const derived = (o, size) => localPath(active.entry.base, `derived/${size}/${o.assetId}.webp`);
// Try each source in turn: small copy, original file, museum server.
function loadImage(image, sources, failed) {
  const rest = sources.filter(Boolean);
  image.addEventListener('error', () => { rest.length ? image.src = rest.shift() : failed?.(); });
  image.src = rest.shift();
}
function picture(o) {
  const image = el('img', null, 'art-image'), remote = externalUrl(o.imageUrl); image.alt = o.imageAlt || o.titleKo || o.title;
  image.decoding = 'async'; image.fetchPriority = 'high';
  const notice = text => add(el('div', null, 'restricted'), el('p', text), textLink('공식 작품 페이지에서 사진 보기 ↗', o.pageUrl));
  if (!o.imageLocalPath && !remote) return notice('사진 재사용 제한 작품이에요. 전시실에서 직접 찾아보세요!');
  const box = add(el('div', null, 'loading'), el('span', '사진을 불러오는 중…', 'meta'), image);
  image.addEventListener('load', () => box.classList.remove('loading'));
  loadImage(image, [o.imageLocalPath && derived(o, 'view'), o.imageLocalPath && localPath(active.entry.base, o.imageLocalPath), remote],
    () => box.replaceWith(notice('사진을 불러올 수 없어요.')));
  return box;
}
// Decorative: the row or button that holds a thumbnail always names the artwork.
function thumb(o, size = 'thumb') {
  if (!o?.imageLocalPath) return el('span', '사진 없음', 'thumb none');
  const image = el('img', null, 'thumb'); image.alt = ''; image.loading = size === 'thumb' ? 'lazy' : 'eager'; image.decoding = 'async';
  loadImage(image, [derived(o, size), localPath(active.entry.base, o.imageLocalPath)]);
  return image;
}
function credits(o) {
  const body = el('div', null, 'credit'), box = details('사진 출처 · 권리', body);
  const fill = a => body.replaceChildren(...[el('p', a.credit || o.imageCredit || o.credit), el('p', a.rights || o.imageRights),
    link('이미지 출처', a.sourcePage || o.imageSourceUrl || o.pageUrl), a.licenseUrl ? document.createTextNode(' · ') : null, a.licenseUrl ? link('라이선스', a.licenseUrl) : null,
    a.sha256 ? el('p', `SHA-256 ${a.sha256}`, 'hash') : null, a.unavailableReason ? el('p', a.unavailableReason) : null].filter(Boolean));
  fill({});
  const load = () => active.attribution().then(map => fill(map.get(o.assetId) || {})).catch(() => {});
  box.addEventListener('toggle', load, { once: true });
  return box;
}
// Where to find one object: floor / gallery / number on its label. Tapping opens the map at that gallery.
function place(o) {
  const room = o.gallery, level = room && active.entry.map ? floorOf(room) : null, stop = active.data.stops.find(s => s.objects.includes(o));
  const box = level ? button(null, () => openMap(stop, room), 'place') : el('div', null, 'place');
  const cell = (name, value) => value ? add(el('span'), el('small', name), el('strong', value)) : null;
  add(box, cell('층', level?.label), cell('전시실', room), cell('전시번호', o.accessionNumber), level ? el('span', '지도 ›', 'go') : null);
  if (level) box.setAttribute('aria-label', `${level.label}, 전시실 ${room}, 전시번호 ${o.accessionNumber || '없음'}. 지도에서 보기`);
  return box;
}
function artwork(o, reference = false) {
  const f = el('figure', null, 'art-frame');
  if (reference) add(f, el('p', '비교 감상용 — Met 소장품 아님', 'notice'));
  return add(f, add(el('div', null, 'art-stage'), picture(o)), reference ? null : place(o),
    add(el('figcaption', null, 'art-caption'), el('strong', o.artInterpretation?.titleKo || o.titleKo || o.title, 'art-title'),
      el('span', [o.artist, o.date].filter(Boolean).join(' · '), 'meta'),
      details('작품 정보 · 사진 출처', el('p', o.title), el('p', reference ? o.museum : `전시실 ${o.gallery || '현장 확인'}`), el('p', [o.medium, o.accessionNumber].filter(Boolean).join(' · '), 'meta'), textLink('공식 작품 페이지 ↗', o.pageUrl), credits(o))));
}
function interpretation(o) {
  const v = o.artInterpretation || o;
  const panel = el('div');
  if (v.creationStory) add(panel, el('h3', '제작 이야기 · 미술사 해설'), el('p', v.creationStory));
  if (v.motifs?.length) {
    add(panel, el('h3', '화가의 표현 · 소재와 의미'));
    for (const m of v.motifs) add(panel, add(el('p', null, 'motif'), el('strong', m.detail), document.createTextNode(` — ${m.meaning} `), el('span', m.basis || '열린 감상', 'badge')));
  }
  if (v.interpretation) add(panel, el('h3', '열린 감상 · 해석'), el('p', v.interpretation));
  if (v.discussionQuestion) add(panel, el('h3', '함께 이야기해요'), el('p', v.discussionQuestion));
  if (v.scriptureDistinction) add(panel, el('h3', '성경 기록과 화가의 표현 구분'), el('p', v.scriptureDistinction));
  if (v.sourceUrl) add(panel, textLink('심화 해설 출처 ↗', v.sourceUrl));
  return panel;
}
// The site runs on plain http, where the clipboard API is blocked; this older way still works.
function copyText(text) {
  const area = el('textarea'); area.value = text; area.readOnly = true; area.className = 'offscreen'; document.body.append(area);
  area.focus({ preventScroll: true }); area.select(); area.setSelectionRange(0, text.length);
  let done = false; try { done = document.execCommand('copy'); } catch { /* reported below */ }
  area.remove(); return done;
}
function askPanel(stop) {
  let object = stop.objects[0];
  const input = el('input'), about = el('p', null, 'meta'), status = el('p', null, 'meta'); input.type = 'text'; input.maxLength = 200; input.enterKeyHint = 'go';
  input.placeholder = '예: 이건 어떻게 만들었어요?'; input.setAttribute('aria-label', 'ChatGPT에게 물어볼 질문'); status.setAttribute('role', 'status');
  const open = link('ChatGPT 열기 ↗', askUrl(askText(stop, object))); open.className = 'button primary';
  const update = () => { open.href = askUrl(askText(stop, object, input.value)); };
  const copy = button('질문 복사', () => { const ok = copyText(askText(stop, object, input.value)); copy.focus({ preventScroll: true }); status.textContent = ok ? '복사했어요. ChatGPT 입력칸을 길게 눌러 붙여 넣으세요.' : '복사하지 못했어요. ‘ChatGPT 열기’를 눌러 주세요.'; });
  input.addEventListener('input', update); input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) open.click(); });
  const panel = add(el('section', null, 'ask'), el('h2', 'ChatGPT에게 더 물어볼까?'), about, input, add(el('div', null, 'ask-buttons'), open, copy), status,
    el('p', '적은 질문과 작품 정보만 ChatGPT로 보내요. 이름은 적지 말고 어른과 함께 써요. 틀린 답도 있을 수 있으니 성경 내용은 위의 성구와 jw.org에서 확인해요.', 'meta'));
  const show = o => { object = o; status.textContent = ''; about.textContent = `‘${o.artInterpretation?.titleKo || o.titleKo || (stop.objects.length === 1 ? stop.title : o.title)}’에 대해 물어봐요. 질문을 비워 두면 재미있는 점을 알려 줘요.`; update(); };
  show(object);
  return { panel, show };
}
function gallery(objects, changed) {
  let index = 0;
  const host = el('div', null, 'gallery-host'), frame = el('div'), controls = el('div', null, 'gallery-controls');
  const deep = el('details', null, 'deep');
  const prev = button('‹', () => show(index - 1)), next = button('›', () => show(index + 1));
  prev.setAttribute('aria-label', '이전 작품'); next.setAttribute('aria-label', '다음 작품');
  const strip = el('div', null, 'thumbs');
  const thumbs = objects.map((o, i) => {
    const b = button(null, () => show(i)); b.setAttribute('aria-label', `작품 ${i + 1} / ${objects.length}: ${o.artInterpretation?.titleKo || o.titleKo || o.title}`);
    return add(b, thumb(o));
  });
  function show(i) {
    index = i;
    const o = objects[i], name = o.artInterpretation?.titleKo || o.titleKo || o.title;
    frame.replaceChildren(artwork(o));
    if (objects.length > 1) {
      const count = el('span', `${i + 1} / ${objects.length} · `); count.className = 'gallery-count';
      frame.querySelector('.art-title').prepend(count);
    }
    prev.disabled = i === 0; next.disabled = i === objects.length - 1;
    thumbs.forEach((b, n) => b.setAttribute('aria-current', String(n === i)));
    // Scroll only the strip; scrollIntoView would also move the page.
    strip.scrollLeft = thumbs[i].offsetLeft - strip.offsetLeft - strip.clientWidth / 2 + 28;
    deep.replaceChildren(el('summary', `그림 깊이 보기${objects.length > 1 ? ` — ${name}` : ''}`), interpretation(o));
    deep.hidden = !o.artInterpretation && !o.creationStory && !o.motifs;
    changed?.(o);
  }
  let x, y;
  frame.addEventListener('touchstart', e => { x = e.touches.length === 1 ? e.touches[0].clientX : null; y = e.touches[0].clientY; }, { passive: true });
  frame.addEventListener('touchend', e => {
    if (x === null) return; // pinch zoom is not a swipe
    const dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y;
    const to = index + (dx < 0 ? 1 : -1);
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && objects[to] && !(window.visualViewport?.scale > 1.05)) show(to);
  }, { passive: true });
  if (objects.length > 1) add(controls, prev, add(strip, ...thumbs), next); else controls.hidden = true;
  add(host, frame, controls); show(0);
  return { host, deep };
}

/* ---------- 관람 정보 ---------- */
const minutesOf = time => time.split(':').reduce((h, m) => Number(h) * 60 + Number(m));
function hours(total) { return [Math.floor(total / 60) ? `${Math.floor(total / 60)}시간` : '', total % 60 ? `${total % 60}분` : ''].filter(Boolean).join(' '); }
const duration = (d, key) => hours(minutesOf(d[key].at(-1).end) - minutesOf(d[key][0].start));
const rooms = s => s.galleries.join('·');
const tone = s => `tone-${(active.data.parts.findIndex(p => p.id === s.part) % 3) + 1}`;
const floorOf = room => active.entry.map?.floors.find(f => f.rooms[room]);
// Without a map, the floor comes only from the guide's own route notes ("1층: …").
function floor(s) {
  const mapped = floorOf(s.galleries[0]); if (mapped) return mapped.label;
  const note = (active.data.routeNotes || []).find(n => /^\d+층/.test(n) && s.galleries.every(g => new RegExp(`(^|\\D)${g}(\\D|$)`).test(n)));
  return note ? note.match(/^\d+층/)[0] : '';
}
const closedRooms = s => s.galleries.filter(g => active.entry.map?.closed.includes(g));
function visitMinutes(d, s) {
  const block = mode === 'free' ? null : d[mode].find(b => b.stopIds.includes(s.stableId));
  return block?.visitMinutes?.[block.stopIds.indexOf(s.stableId)] ?? s.minutes;
}
function sign(s) { const n = el('span', rooms(s), `sign ${tone(s)}`); n.setAttribute('aria-label', `전시실 ${rooms(s)}`); n.setAttribute('role', 'img'); return n; }
function courseLabel(d) {
  if (mode === 'free') return '시간에 상관없이, 보고 싶은 작품부터 자유롭게 보세요.';
  return `${d[mode][0].start}–${d[mode].at(-1).end} · 이동과 휴식 포함`;
}
function progressBar(d, part) {
  const p = progress(d, mode, completed, part), bar = el('progress'); bar.max = p.total; bar.value = p.done; bar.setAttribute('aria-label', '코스 진행률');
  return { bar, text: el('span', `${p.total}곳 중 ${p.done}곳 완료`, 'course-progress') };
}
// Where to go next: the saved stop if unfinished, else the first unfinished stop after it.
function nextUp(d, part) {
  const ids = course(d, mode).filter(id => part === undefined || d.stops.find(s => s.stableId === id).part === part), saved = readStorage(`museum-buddy:${d.guideId}:current`), at = ids.indexOf(saved);
  const id = [...ids.slice(Math.max(at, 0)), ...ids].find(x => !completed.has(x));
  return d.stops.find(s => s.stableId === id);
}
// "1층 / 103 / 02.4.105b" — inside a map room, list every number to look for there.
function address(s, room) {
  const objects = room ? s.objects.filter(o => o.gallery === room) : s.objects, first = objects[0] || s.objects[0];
  const numbers = objects.map(o => o.accessionNumber).filter(Boolean);
  return [floorOf(first.gallery)?.label || floor(s), first.gallery, room ? numbers.join(', ') : `${numbers[0] || ''}${numbers.length > 1 ? ` 외 ${numbers.length - 1}점` : ''}`].filter(Boolean).join(' / ');
}
function row(d, s, room) {
  const done = completed.has(s.stableId), a = internal('', route(s.stableId)); a.className = `stop-row ${done ? 'done' : ''}`;
  const text = add(el('span'), el('strong', s.title), add(el('span', null, 'meta'), done ? el('span', '✓ 봤어요 · ', `done-mark ${tone(s)}`) : null, document.createTextNode(`${s.order}번${mode === 'free' ? '' : ` · ${visitMinutes(d, s)}분`}${s.objects.length > 1 ? ` · 작품 ${s.objects.length}점` : ''}`), closedRooms(s).length ? el('span', ' · 닫힘 표시', 'closed-mark') : null), el('span', address(s, room), 'meta address'));
  // The gallery sign opens the map there; inside the map itself it is only a label.
  let mark = sign(s);
  if (active.entry.map && !room) { mark = button(rooms(s), () => openMap(s), `sign ${tone(s)}`); mark.setAttribute('aria-label', `전시실 ${rooms(s)} 지도에서 보기`); }
  const li = add(el('li'), add(a, thumb(s.objects.find(o => o.imageLocalPath)), text), mark); li.dataset.stop = s.stableId;
  return li;
}
const list = (d, stops, room) => add(el('ul', null, 'stops'), ...stops.map(s => row(d, s, room)));

/* ---------- 머리글 · 설정 · 찾기 ---------- */
function choices(title, name, value, options, change, cls = 'setting') {
  const set = add(el('fieldset', null, cls), el('legend', title)), group = el('div', null, 'choices');
  for (const [key, text] of options) {
    const input = el('input'); input.type = 'radio'; input.name = name; input.value = key; input.checked = key === value;
    input.addEventListener('change', () => change(key));
    add(group, add(el('label'), input, el('span', text)));
  }
  return add(set, group);
}
function courseChooser(name, cls) {
  const d = active.data;
  return choices('관람 코스', name, mode, [['compactSchedule', `추천 ${duration(d, 'compactSchedule')}`], ['schedule', `전체 ${duration(d, 'schedule')}`], ['free', '자유 관람']], value => {
    mode = value; save(`museum-buddy:${d.guideId}:mode`, mode); renderGuide(current, currentPart);
    main.querySelector(`input[name="${name}"]:checked`)?.focus({ preventScroll: true });
  }, cls);
}
const systemDark = matchMedia('(prefers-color-scheme: dark)');
function applySettings() {
  const theme = readStorage('museum-buddy:theme') || 'auto', dark = theme === 'dark' || (theme === 'auto' && systemDark.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.text = readStorage('museum-buddy:text') || 'normal';
  document.querySelector('meta[name=theme-color]').content = dark ? '#14161a' : '#ffffff';
}
function setting(key, value) {
  if (save(`museum-buddy:${key}`, value)) return applySettings();
  // Storage blocked: still honour the choice until the page is closed.
  document.documentElement.dataset[key] = value === 'auto' ? (systemDark.matches ? 'dark' : 'light') : value;
}
function openDialog(id, title, cls, ...children) {
  const box = el('dialog', null, cls), heading = el('h2', title); box.id = id; heading.id = `${id}-title`; box.setAttribute('aria-labelledby', heading.id);
  add(box, add(el('div', null, 'dialog-head'), heading, button('닫기', () => box.close())), ...children);
  box.addEventListener('close', () => box.remove());
  box.addEventListener('click', e => { if (e.target === box) box.close(); });
  document.body.append(box); box.showModal();
  return box;
}
function openSettings(inGuide) {
  openDialog('settings-panel', '설정', 'sheet', inGuide ? courseChooser('dialog-mode') : null,
    choices('글자 크기', 'text', readStorage('museum-buddy:text') || 'normal', [['normal', '보통'], ['large', '크게'], ['xlarge', '아주 크게']], v => setting('text', v)),
    choices('화면 밝기', 'theme', readStorage('museum-buddy:theme') || 'auto', [['auto', '기기 설정'], ['light', '밝게'], ['dark', '어둡게']], v => setting('theme', v)),
    inGuide ? add(el('section', null, 'restart-setting'), el('h3', '탐험 다시 시작하기'), el('p', '이 박물관의 완료 기록을 지우고 시작 화면으로 돌아가요.', 'meta'), button('처음부터 다시 탐험', confirmRestart)) : null);
}
function confirmRestart() {
  const message = el('p', '이 박물관의 완료 기록과 마지막 위치를 지우고, 추천 코스의 처음 화면으로 돌아갈까요? 지운 기록은 되돌릴 수 없어요.');
  const error = el('p'); error.setAttribute('role', 'alert');
  const box = openDialog('restart-panel', '처음부터 다시 탐험할까요?', 'sheet', message, error,
    button('취소', () => box.close()), button('기록 지우고 처음으로', () => {
      try { resetGuideProgress(active.data, localStorage); }
      catch { error.textContent = '브라우저 저장소에 접근할 수 없어 초기화하지 못했어요. 저장소 권한을 확인해 주세요.'; return; }
      completed.clear(); mode = active.data.recommendedSchedule;
      document.querySelectorAll('dialog').forEach(dialog => dialog.close());
      history.replaceState(null, '', route()); renderGuide(null);
      const notice = el('p', '완료 기록을 지웠어요. ‘탐험 시작!’을 눌러 다시 출발해요.'); notice.setAttribute('role', 'status'); main.prepend(notice);
      window.scrollTo(0, 0); main.focus({ preventScroll: true });
    }, 'primary'));
}
function openSearch() {
  const d = active.data, input = el('input'); input.type = 'search'; input.placeholder = '예: 고흐, 614, 13.225.4'; input.setAttribute('aria-label', '작품명, 화가, 전시실, 전시번호, 성구로 찾기');
  const filter = el('select'); filter.setAttribute('aria-label', '부별로 보기');
  for (const p of [{ id: '', title: '모든 부' }, ...d.parts]) { const o = el('option', p.title); o.value = p.id; filter.append(o); }
  const results = el('div'), count = el('p', null, 'meta'); count.setAttribute('aria-live', 'polite');
  function update() {
    const found = searchStops(d, input.value, filter.value);
    count.textContent = found.length ? `${found.length}곳` : '찾는 작품이 없어요. 전시실 번호나 화가 이름으로 다시 찾아보세요.';
    results.replaceChildren(list(d, found));
  }
  input.addEventListener('input', update); filter.addEventListener('change', update); update();
  const box = openDialog('search-panel', '작품 찾기', '', add(el('div', null, 'filters'), input, filter), count, results);
  // The same stop can be picked again, which fires no hashchange.
  results.addEventListener('click', e => { if (e.target.closest('a')) box.close(); });
  input.focus();
}
// Floor map: rooms are placed from the guide's map.json, never guessed.
function openMap(focusStop, focusRoom) {
  const d = active.data, plan = active.entry.map, ids = course(d, mode);
  const focus = focusStop || d.stops.find(s => s.stableId === current) || nextUp(d, currentPart) || d.stops[0];
  let room = focusRoom || focus.galleries[0], level = floorOf(room), zoom = 1, box;
  const view = el('div', null, 'map-view'), canvas = el('div', null, 'map-canvas'), info = el('div', null, 'map-info'), tabs = el('div');
  view.tabIndex = 0; view.setAttribute('role', 'group'); view.setAttribute('aria-label', '전시실 지도. 밀어서 움직일 수 있어요.');
  const widths = () => [view.clientWidth, Math.max(view.clientWidth, 1150), Math.max(view.clientWidth * 1.7, 1900)];
  const center = () => { const [x, y] = level.rooms[room] || [.5, .5]; view.scrollLeft = x * canvas.offsetWidth - view.clientWidth / 2; view.scrollTop = y * canvas.offsetHeight - view.clientHeight / 2; };
  const resize = z => {
    // Zoom around what is in the middle of the screen now.
    const x = (view.scrollLeft + view.clientWidth / 2) / canvas.offsetWidth, y = (view.scrollTop + view.clientHeight / 2) / canvas.offsetHeight;
    zoom = z; canvas.style.width = `${widths()[z]}px`; canvas.classList.toggle('far', z === 0 && view.clientWidth < 900);
    view.scrollLeft = x * canvas.offsetWidth - view.clientWidth / 2; view.scrollTop = y * canvas.offsetHeight - view.clientHeight / 2;
    out.disabled = z === 0; into.disabled = z === 2;
  };
  const out = button('−', () => resize(zoom - 1)), into = button('+', () => resize(zoom + 1)); out.setAttribute('aria-label', '작게'); into.setAttribute('aria-label', '크게');
  function pick(value) {
    room = value;
    canvas.querySelectorAll('.pin').forEach(p => p.setAttribute('aria-pressed', String(p.dataset.room === room)));
    const stops = d.stops.filter(s => s.galleries.includes(room));
    info.replaceChildren(el('h3', `전시실 ${room} · ${level.label}`));
    if (plan.closed.includes(room)) add(info, el('p', `Met 지도에 ‘닫힘’으로 표시된 방이에요 (${plan.checkedLabel} 확인). 당일 바뀔 수 있으니 가기 전에 안내 직원에게 물어보세요.`, 'closed-note'));
    add(info, list(d, stops, room));
  }
  function show(next) {
    level = next;
    const image = el('img'); image.src = localPath(active.entry.base, level.image); image.alt = `${level.label} 평면도`; image.width = level.width; image.height = level.height;
    canvas.replaceChildren(image);
    for (const [name, [x, y]] of Object.entries(level.rooms)) {
      const stops = d.stops.filter(s => s.galleries.includes(name)); if (!stops.length) continue;
      const done = stops.every(s => completed.has(s.stableId)), closed = plan.closed.includes(name);
      const pin = button(name, () => pick(name), `pin ${tone(stops[0])}`); pin.dataset.room = name;
      if (!stops.some(s => ids.includes(s.stableId))) pin.classList.add('extra');
      if (closed) pin.classList.add('closed');
      if (done) pin.classList.add('seen');
      pin.setAttribute('aria-label', `전시실 ${name}, 작품 ${stops.length}곳${done ? ', 다 봤어요' : ''}${closed ? ', 닫힘 표시' : ''}`);
      pin.style.left = `${x * 100}%`; pin.style.top = `${y * 100}%`; canvas.append(pin);
    }
    if (!level.rooms[room]) room = (d.stops.find(s => ids.includes(s.stableId) && !completed.has(s.stableId) && level.rooms[s.galleries[0]]) || d.stops.find(s => level.rooms[s.galleries[0]]))?.galleries[0];
    if (room) pick(room);
    if (box) center();
  }
  add(tabs, choices('층', 'floor', level.id, plan.floors.map(f => [f.id, f.label]), id => show(plan.floors.find(f => f.id === id)), 'floors'));
  add(view, canvas); show(level);
  const legend = el('p', '색 번호: 우리 코스 · 테두리만: 추가 감상 · 줄 그은 번호: 닫힘 표시', 'meta');
  box = openDialog('map-panel', '전시실 지도', '', add(el('div', null, 'map-bar'), tabs, add(el('div', null, 'zoom'), out, into)), view, info, legend,
    el('p', `${plan.credit} · ${plan.checkedLabel} 기준`, 'meta'), textLink('Met 공식 지도에서 지금 상태 보기 ↗', plan.sourceUrl));
  box.addEventListener('click', e => { if (e.target.closest('.stop-row')) document.querySelectorAll('dialog').forEach(x => x.close()); });
  resize(1); center();
}
function renderHeader(place) {
  const stop = place === 'stop' && active.data.stops.find(s => s.stableId === current);
  const [text, hash] = stop ? [`‹ ${partName(partOf(stop))} 목록`, partRoute(stop.part)] : place === 'part' || place === 'stop' ? ['‹ 전체 안내', route()] : ['Museum Buddy', location.hostname === 'museum-buddy.github.io' ? '/' : '#/'];
  const home = internal(text, hash); home.className = 'brand';
  const tools = el('nav', null, 'tools'); tools.setAttribute('aria-label', '도구');
  if (place !== 'home') add(tools, button('찾기', openSearch), active.entry.map ? button('지도', () => openMap()) : link('지도 ↗', active.data.museumMap));
  header.replaceChildren(home, add(tools, button('설정', () => openSettings(place !== 'home'))));
}

/* ---------- 가이드 첫 화면 · 부별 화면 ---------- */
function nextCard(d, part) {
  const next = nextUp(d, part), started = completed.size || readStorage(`museum-buddy:${d.guideId}:current`);
  if (!next) return el('p', part === undefined ? '이 코스의 작품을 모두 봤어요! 가장 기억에 남는 작품은 무엇이었나요?' : '이 부의 작품을 모두 봤어요!', 'break');
  const card = internal('', route(next.stableId)); card.className = `next-up ${tone(next)}`;
  return add(card, thumb(next.objects.find(o => o.imageLocalPath), 'view'), add(el('span'),
    add(el('span', null, 'where'), sign(next), el('strong', next.title)), el('span', started ? '이어서 탐험하기' : '탐험 시작!', 'button primary')));
}
// Course blocks that belong to a part; a block without stops (lunch) belongs to none.
const blocksOf = (d, id) => mode === 'free' ? [] : d[mode].filter(b => b.stopIds.some(x => d.stops.find(s => s.stableId === x).part === id));
function partCard(d, p) {
  const stops = d.stops.filter(s => s.part === p.id), blocks = blocksOf(d, p.id), got = progress(d, mode, completed, p.id);
  const card = internal('', partRoute(p.id)); card.className = `part-card tone-${(d.parts.indexOf(p) % 3) + 1}`;
  return add(card, thumb(stops.flatMap(s => s.objects).find(o => o.imageLocalPath)), add(el('span'), el('strong', p.title), el('span', p.description, 'meta'),
    el('span', [blocks.length ? `${blocks[0].start}–${blocks.at(-1).end}` : '', `${got.total}곳 중 ${got.done}곳 완료`].filter(Boolean).join(' · '), 'part-status')));
}
function overview(d) {
  document.title = d.title;
  const { bar, text } = progressBar(d);
  add(main, el('h1', d.title), el('p', d.subtitle, 'meta'), nextCard(d), courseChooser('mode', 'course'),
    add(el('div', null, 'status'), el('p', courseLabel(d), 'meta'), bar, add(el('p', null, 'meta'), text)));
  const parts = add(el('section', null, 'parts'), el('h2', '골라서 들어가기'));
  d.parts.forEach((p, i) => {
    add(parts, partCard(d, p));
    // Show a break where the schedule puts it: between this part and the next one.
    const end = blocksOf(d, p.id).at(-1), start = blocksOf(d, d.parts[i + 1]?.id)[0];
    if (end && start) d[mode].slice(d[mode].indexOf(end) + 1, d[mode].indexOf(start)).filter(b => !b.stopIds.length)
      .forEach(b => add(parts, add(el('p', null, 'break'), el('span', `${b.start}–${b.end}`), el('span', b.section))));
  });
  add(main, parts);

  const routeInfo = details('동선 안내'); routeInfo.classList.add('adult');
  if (mode === 'compactSchedule') add(routeInfo, el('p', d.compactScheduleNote));
  for (const note of d.routeNotes || []) add(routeInfo, el('p', note));
  add(routeInfo, add(el('p'), textLink('공식 실내 지도 ↗', d.museumMap), textLink('동선 참고 평면도 ↗', d.routeMapSource)));
  const count = pick => d.stops.reduce((n, s) => n + (s[pick]?.length || 0), 0);
  const notes = details('방문 전 확인', el('p', `${d.stops.length}개 지점 · 실제 작품 ${count('objects')}점 · 외부 비교 ${count('referenceObjects')}점`));
  (d.notes || []).forEach(n => add(notes, el('p', n)));
  add(main, routeInfo, notes, el('p', `자료 확인 ${d.dataChecked} · 방문 계획 ${d.visitDate} · 전시실은 당일 바뀔 수 있어요.`, 'meta'));
}
function partPage(d, p) {
  const ids = course(d, mode), stops = d.stops.filter(s => s.part === p.id), extras = stops.filter(s => !ids.includes(s.stableId)), at = d.parts.indexOf(p);
  const byId = new Map(d.stops.map(s => [s.stableId, s])), { bar, text } = progressBar(d, p.id);
  document.title = `${p.title} — ${d.title}`;
  add(main, el('h1', p.title), el('p', p.description, 'meta'), add(el('div', null, 'status'), bar, add(el('p', null, 'meta'), text)), nextCard(d, p.id));
  if (mode === 'free') add(main, list(d, stops));
  for (const b of blocksOf(d, p.id)) add(main, add(el('h2', null, 'block-head'), el('time', `${b.start}–${b.end}`), el('span', b.section), el('span', `이동·여유 ${b.walkAndBufferMinutes || 0}분`, 'meta')), list(d, b.stopIds.map(id => byId.get(id))));
  if (extras.length) add(main, details(`시간이 남으면 · 추가 감상 ${extras.length}곳`, list(d, extras)));
  const near = el('nav', null, 'jump'); near.setAttribute('aria-label', '다른 부로 이동');
  for (const q of [d.parts[at - 1], d.parts[at + 1]]) if (q) {
    const a = internal(q === d.parts[at - 1] ? `‹ ${partName(q)}` : `${partName(q)} ›`, partRoute(q.id)); a.className = `button tone-${(d.parts.indexOf(q) % 3) + 1}`; add(near, a);
  }
  add(main, near);
}

/* ---------- 관람 화면 ---------- */
function wayfinding(d, stop, ids) {
  const index = ids.indexOf(stop.stableId), next = d.stops.find(s => s.stableId === ids[index + 1]);
  const { bar, text } = progressBar(d, stop.part), closed = closedRooms(stop), here = sign(stop); if (stop.galleries.length > 1) here.classList.add('pair');
  const to = index < 0 ? null : add(el('div', null, 'to'), el('span', next ? '다음 전시실' : '마지막', 'meta'), el('strong', next ? (rooms(next) === rooms(stop) ? '같은 방' : rooms(next)) : '작품이에요'));
  const inPart = ids.filter(id => d.stops.find(s => s.stableId === id).part === stop.part).indexOf(stop.stableId);
  const hereText = active.entry.map ? button(null, () => openMap(stop), 'here') : el('div', null, 'here');
  return add(el('div', null, 'wayfinding'),
    add(el('div', null, 'rooms'), here, add(hereText, el('span', active.entry.map ? '지금 전시실 · 지도에서 보기' : '지금 전시실', 'meta'), el('strong', [floor(stop), stop.section].filter(Boolean).join(' · '))), to),
    bar, add(el('p', null, 'count meta'), el('span', index < 0 ? '코스 밖 추가 감상 · 진행률에 넣지 않아요' : `${partName(partOf(stop))} ${inPart + 1}번째 작품`), text),
    closed.length ? el('p', `전시실 ${closed.join('·')}은 Met 지도에 ‘닫힘’으로 표시돼 있어요 (${active.entry.map.checkedLabel} 확인). 당일 바뀔 수 있으니 가기 전에 안내 직원에게 물어보세요.`, 'closed-note') : null);
}
function navigation(d, stop, ids) {
  const nav = el('nav', null, 'navigation'), id = stop.stableId, index = ids.indexOf(id), done = completed.has(id); nav.setAttribute('aria-label', '코스 이동');
  const at = d.stops.indexOf(stop), find = x => d.stops.find(s => s.stableId === x);
  const go = (label, target, cls) => { const b = button(label, () => navigate(target.stableId), cls); return add(b, el('small', `전시실 ${rooms(target)}`)); };
  const before = find(ids[index - 1]), after = find(ids[index + 1]);
  const prev = button('‹ 이전', () => navigate(before.stableId), 'prev'); prev.disabled = !before;
  const check = button(done ? '✓ 봤어요' : '다 봤어요', () => {
    if (done) completed.delete(id); else completed.add(id);
    const saved = save(completionKey(d.guideId, id), done ? '0' : '1');
    // Refresh only progress and buttons, so the photo, open answers and scroll position stay put.
    main.querySelector('.wayfinding').replaceWith(wayfinding(d, stop, ids));
    nav.replaceWith(navigation(d, stop, ids));
    const p = progress(d, mode, completed), q = progress(d, mode, completed, stop.part);
    document.getElementById('save-message').textContent = !saved ? '브라우저 저장이 막혀 있어, 새로고침하면 기록이 사라져요.' : !done && p.done === p.total ? '이 코스를 모두 봤어요!' : !done && q.done === q.total ? `${partName(partOf(stop))}를 모두 봤어요!` : '';
    document.getElementById('complete').focus({ preventScroll: true });
  }, done ? '' : 'primary'); check.id = 'complete'; check.setAttribute('aria-pressed', String(done));
  const strong = done ? 'next primary' : 'next';
  let next;
  if (index < 0) next = go('코스로 ›', d.stops.slice(at).find(s => ids.includes(s.stableId)) || find(ids[0]), strong);
  else if (after) next = go(after.part === stop.part ? '다음 ›' : `${partName(partOf(after))}로 ›`, after, strong);
  else next = button('작품 목록', () => navigate(), strong);
  const message = el('p'); message.id = 'save-message'; message.setAttribute('role', 'status');
  return add(nav, message, add(el('div', null, 'buttons'), prev, check, next));
}
function stopPage(d, stop, ids) {
  save(`museum-buddy:${d.guideId}:current`, stop.stableId);
  document.title = `${stop.order}. ${stop.title} — ${d.title}`;
  const part = d.parts.find(p => p.id === stop.part), ask = askPanel(stop), art = gallery(stop.objects, ask.show), reading = el('article', null, 'reading');
  add(reading, add(el('header', null, 'stop-title'), el('p', `${part.title} · ${stop.order}번`, 'eyebrow'), el('h1', stop.title), el('p', stop.hook, 'hook')),
    section('그림을 보며 이야기해요', stop.story, 'story'));
  for (const o of stop.referenceObjects || []) add(reading, add(el('section', null, 'compare'), artwork(o, true), details('비교 작품 깊이 보기', interpretation(o))));
  if (stop.scriptures.length) {
    const scriptures = section('성경에서 읽어 볼까?');
    stop.scriptures.forEach(s => {
      const item = add(el('div', null, 'scripture'), link(`${s.reference} ↗`, s.wolUrl || s.url));
      if (s.excerpt) {
        const quote = el('blockquote', s.excerpt); quote.cite = externalUrl(s.excerptUrl || s.wolUrl) || '';
        add(item, quote, add(el('p', null, 'credit'), link(s.excerptReference, s.excerptUrl || s.wolUrl), document.createTextNode(` · ${s.excerptSource}`)));
      }
      add(scriptures, item);
    });
    add(reading, scriptures);
  }
  const resources = stop.resources?.length ? details('더 읽기 · 출처', ...stop.resources.map(r => add(el('p'), textLink(`${r.title || r.reference || '자료 보기'} ↗`, r.url)))) : null;
  add(reading, section('이 작품은 언제 만들어졌을까?', stop.historicalBackground),
    add(section('찾아볼까?', stop.mission, 'mission'), details('정답이 궁금해요!', el('p', stop.missionAnswer))), art.deep,
    section('배울 점', stop.meaning), ask.panel,
    add(el('div', null, 'more'), details('기록과 해석 구분', el('p', stop.evidenceNote)),
      details('어른과 함께 · 작품 분류', el('p', [stop.relation, stop.artistNameKo, stop.artMovement, mode === 'free' ? '' : `기본 관람 ${stop.minutes}분`].filter(Boolean).join(' · '))), resources),
    el('p', `전시실 자료 확인 ${d.dataChecked} · 당일 바뀔 수 있어요.`, 'meta'));
  add(main, wayfinding(d, stop, ids), add(el('div', null, 'stop-layout'), art.host, reading), navigation(d, stop, ids));
  // After this photo arrives, warm the next one while the family walks.
  const next = d.stops.find(s => s.stableId === ids[ids.indexOf(stop.stableId) + 1])?.objects[0];
  if (next?.imageLocalPath) art.host.querySelector('.art-image')?.addEventListener('load', () => { new Image().src = derived(next, 'view'); }, { once: true });
}
function renderGuide(stopId, partId) {
  current = stopId; currentPart = partId;
  const d = active.data, ids = course(d, mode), stop = d.stops.find(s => s.stableId === stopId), part = d.parts.find(p => p.id === partId);
  main.replaceChildren(); main.className = stop ? tone(stop) : part ? `tone-${(d.parts.indexOf(part) % 3) + 1}` : '';
  renderHeader(stopId ? 'stop' : part ? 'part' : 'guide');
  if (stop) stopPage(d, stop, ids);
  else if (stopId) add(main, el('h1', '지점을 찾을 수 없습니다.'), internal('가이드 처음으로', route()));
  else if (part) partPage(d, part);
  else overview(d);
}
function renderHome() {
  document.title = '가족 박물관 가이드'; main.className = ''; renderHeader('home');
  const guides = el('div', null, 'guides');
  for (const entry of catalog) {
    const m = entry.manifest, card = add(el('section', null, 'guide-card'), el('h2', m.title), el('p', `${m.location.name}, ${m.location.city}`, 'meta'));
    entry.parts.forEach((p, i) => {
      const a = internal('', `#/guides/${entry.slug}/parts/${encodeURIComponent(p.id)}`); a.className = `part-card tone-${(i % 3) + 1}`;
      const image = el('img', null, 'thumb'); image.alt = ''; image.decoding = 'async'; if (p.cover) image.src = localPath(entry.base, `derived/thumb/${p.cover}.webp`);
      add(card, add(a, image, add(el('span'), el('strong', p.title), el('span', p.description, 'meta'), el('span', `작품 ${p.stopCount}곳`, 'part-status'))));
    });
    const all = internal(`전체 코스와 일정 보기 · 추천 ${hours(entry.recommendedMinutes)}`, `#/guides/${entry.slug}`); all.className = 'button';
    add(guides, add(card, all));
  }
  main.replaceChildren(el('h1', '어디부터 탐험할까요?'), guides);
}
async function render() {
  const token = ++renderId;
  try {
    const parts = location.hash.replace(/^#\/?/, '').split('/');
    document.querySelectorAll('dialog').forEach(box => box.close());
    if (!parts[0]) { current = null; renderHome(); window.scrollTo(0, 0); return; }
    if (parts[0] !== 'guides' || !validSlug(parts[1]) || (parts.length !== 2 && !(parts.length === 4 && ['stops', 'parts'].includes(parts[2])))) throw Error('올바르지 않은 가이드 주소입니다.');
    const entry = catalog.find(x => x.slug === parts[1]); if (!entry) throw Error('가이드를 찾을 수 없습니다.');
    if (!cache.has(entry.slug)) cache.set(entry.slug, await loadGuide(entry));
    if (token !== renderId) return;
    active = cache.get(entry.slug);
    const stored = readStorage(`museum-buddy:${active.data.guideId}:mode`);
    mode = ['schedule','compactSchedule','free'].includes(stored) ? stored : active.data.recommendedSchedule;
    completed = new Set(active.data.stops.filter(s => readStorage(completionKey(active.data.guideId,s.stableId)) === '1').map(s => s.stableId));
    const from = current;
    const id = parts[3] ? decodeURIComponent(parts[3]) : null;
    const part = parts[2] === 'parts' ? active.data.parts.find(p => String(p.id) === id) : null;
    if (parts[2] === 'parts' && !part) throw Error('이 부를 찾을 수 없습니다.');
    renderGuide(part ? null : id, part?.id);
    window.scrollTo(0, 0); main.focus({ preventScroll: true });
    // Coming back from a stop: return to that row instead of the top of a long list.
    const back = !current && from && [...main.querySelectorAll('[data-stop]')].find(n => n.dataset.stop === from);
    if (back) { const fold = back.closest('details'); if (fold) fold.open = true; back.scrollIntoView({ block: 'center' }); }
  } catch(e) { if (token === renderId) { renderHeader('home'); main.className = ''; main.replaceChildren(el('h1','가이드를 열 수 없습니다'),el('p',e.message),internal('목록으로 돌아가기','#/')); } }
}
// The heading font waits until photos are done, so it never competes with them.
window.addEventListener('load', () => setTimeout(() => {
  const font = new FontFace('Museum Buddy Sign', 'url("app/fonts/museum-buddy-sign.woff2")', { weight: '700' });
  font.load().then(f => document.fonts.add(f)).catch(() => {});
}, 2500));
applySettings();
systemDark.addEventListener('change', applySettings);
try { catalog = await readJson('guides.json'); await render(); window.addEventListener('hashchange',render); }
catch(e) { main.replaceChildren(el('h1','콘텐츠 목록을 불러오지 못했습니다'),el('p',e.message)); }
