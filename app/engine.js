export const validSlug = s => typeof s === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
export function localPath(base, path) {
  if (typeof path !== 'string' || !path || path.includes('\\') || path.includes('%') || path.includes('?') || path.includes('#') || path.startsWith('/') || path.split('/').some(x => !x || x === '.' || x === '..') || /^[a-z]+:/i.test(path)) throw Error('허용되지 않은 콘텐츠 경로');
  return `${base}/${path}`;
}
export function externalUrl(value) {
  try { const u = new URL(value); return ['http:', 'https:'].includes(u.protocol) ? u.href : null; } catch { return null; }
}
export function validateGuide(d) {
  if (!validSlug(d.guideId) || !Array.isArray(d.stops) || !d.stops.length) throw Error('가이드 형식 오류');
  const ids = new Map(d.stops.map(s => [s.stableId, s]));
  if (ids.size !== d.stops.length || new Set(d.stops.map(s => s.order)).size !== ids.size) throw Error('중복 관람 지점');
  for (const key of ['schedule', 'compactSchedule']) {
    const seen = new Set();
    for (const b of d[key]) {
      if (b.stopIds.length !== b.stopOrders.length || (b.visitMinutes && b.visitMinutes.length !== b.stopIds.length)) throw Error('코스 길이 오류');
      b.stopIds.forEach((id, i) => {
        if (!ids.has(id) || ids.get(id).order !== b.stopOrders[i] || seen.has(id)) throw Error('코스 순서 오류');
        seen.add(id);
      });
    }
    if (key === 'schedule' && seen.size !== ids.size) throw Error('전체 코스 누락');
  }
  return d;
}
export function course(d, mode) {
  return mode === 'free' ? d.stops.map(s => s.stableId) : d[mode].flatMap(b => b.stopIds);
}
export function progress(d, mode, completed, part) {
  const inPart = part === undefined ? null : new Set(d.stops.filter(s => s.part === part).map(s => s.stableId));
  const ids = course(d, mode).filter(id => !inPart || inPart.has(id));
  return { done: ids.filter(id => completed.has(id)).length, total: ids.length };
}
export function searchStops(d, query, part = '') {
  const q = query.trim().toLocaleLowerCase();
  return d.stops.filter(s => (!part || String(s.part) === part) && JSON.stringify([s.title, s.artistNameKo, s.galleries, s.scriptures, s.objects.map(o => [o.title, o.titleKo, o.artist, o.gallery, o.accessionNumber])]).toLocaleLowerCase().includes(q));
}
// Question for an outside chat app: public artwork facts only, never names or visit records.
export function askText(stop, o, question = '') {
  const name = o.artInterpretation?.titleKo || o.titleKo || (stop.objects.length === 1 ? stop.title : '');
  return ['메트로폴리탄 미술관에서 이 작품을 보고 있어요. 초등학생도 이해할 수 있게 쉬운 한국어로 짧게 답해 주세요. 확실하지 않은 것은 모른다고 말해 주세요.',
    `작품: ${name ? `${name} (${o.title})` : o.title}`,
    o.artist && `작가: ${o.artist}`, o.date && `제작 시기: ${o.date}`, o.medium && `재료: ${o.medium}`,
    o.accessionNumber && `소장번호: ${o.accessionNumber}`, `공식 페이지: ${o.pageUrl}`,
    stop.scriptures.length && `함께 읽는 성구: ${stop.scriptures.map(s => s.reference).join(', ')}`,
    `질문: ${question.trim() || '이 작품에서 재미있는 점을 세 가지 알려 주세요. 그다음 제 질문을 기다려 주세요.'}`].filter(Boolean).join('\n');
}
export const askUrl = text => `https://chatgpt.com/?q=${encodeURIComponent(text)}`;
export const completionKey = (guideId, stableId) => `museum-buddy:${guideId}:${stableId}`;
export function resetGuideProgress(d, storage) {
  if (!validSlug(d.guideId)) throw Error('가이드 식별자 오류');
  for (const s of d.stops) storage.removeItem(completionKey(d.guideId, s.stableId));
  storage.removeItem(`museum-buddy:${d.guideId}:current`);
  storage.removeItem(`museum-buddy:${d.guideId}:mode`);
}
export async function readJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error(`콘텐츠를 불러오지 못했습니다 (${response.status})`);
  return response.json();
}
export async function loadGuide(entry) {
  if (!validSlug(entry.slug) || entry.base !== `content/guides/${entry.slug}`) throw Error('모듈 경로 오류');
  const m = entry.manifest; // already in guides.json; saves a round trip
  if (m.slug !== entry.slug || m.guideId !== entry.slug) throw Error('모듈 식별자 오류');
  const d = await readJson(localPath(entry.base, m.dataFile));
  if (d.guideId !== m.guideId) throw Error('콘텐츠 식별자 오류');
  // Photo credits are fetched on demand so they never delay the first photo.
  let credits;
  const attribution = () => credits ??= readJson(localPath(entry.base, m.attributionFile)).then(a => {
    if (a.guideId !== m.guideId) throw Error('콘텐츠 식별자 오류');
    return new Map(a.assets.map(x => [x.assetId, x]));
  }).catch(e => { credits = undefined; throw e; });
  return { entry, manifest: m, data: validateGuide(d), attribution };
}
