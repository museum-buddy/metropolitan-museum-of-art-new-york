import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validSlug, localPath, externalUrl, validateGuide, course, progress, searchStops, completionKey, askText, askUrl, resetGuideProgress } from '../app/engine.js';
const d = JSON.parse(readFileSync(new URL('../data/guide.json', import.meta.url)));
test('restart clears only this guide and preserves other museums and display settings', () => {
  const saved = new Map(d.stops.map(s => [completionKey(d.guideId,s.stableId),'1']));
  saved.set(`museum-buddy:${d.guideId}:current`,d.stops[4].stableId);
  saved.set(`museum-buddy:${d.guideId}:mode`,'free');
  saved.set('museum-buddy:another-museum:stop-a','1'); saved.set('museum-buddy:text','xlarge'); saved.set('museum-buddy:theme','dark');
  resetGuideProgress(d,{removeItem:key=>saved.delete(key)});
  assert.deepEqual([...saved], [['museum-buddy:another-museum:stop-a','1'],['museum-buddy:text','xlarge'],['museum-buddy:theme','dark']]);
  assert.throws(()=>resetGuideProgress({...d,guideId:'../bad'},{removeItem(){throw Error('must not run');}}));
  assert.throws(()=>resetGuideProgress(d,{removeItem(){throw Error('storage blocked');}}),/storage blocked/);
});
test('46 stops, 60 actual artworks, one excluded reference', () => {
  validateGuide(d);
  assert.equal(d.stops.length, 46);
  assert.equal(d.stops.reduce((n,s) => n+s.objects.length,0),60);
  assert.equal(d.stops.flatMap(s => s.referenceObjects || []).length,1);
  assert.equal(course(d,'schedule').length,46);
  assert.equal(course(d,'compactSchedule').length,38);
});
test('course uses stable ID array order and rejects inconsistent display order', () => {
  for(const mode of ['schedule','compactSchedule']) assert.deepEqual(course(d,mode), d[mode].flatMap(b => b.stopIds));
  const bad = structuredClone(d); bad.schedule[0].stopOrders.reverse(); assert.throws(() => validateGuide(bad));
});
test('off-course completion cannot inflate compact progress', () => {
  const outside = d.stops.find(s => !course(d,'compactSchedule').includes(s.stableId));
  assert.deepEqual(progress(d,'compactSchedule',new Set([outside.stableId,'mauritshuis-670'])), {done:0,total:38});
  assert.equal(progress(d,'free',new Set([outside.stableId])).done,1);
  assert.equal(completionKey(d.guideId,outside.stableId),`museum-buddy:${d.guideId}:${outside.stableId}`);
});
test('search titles, artists, galleries, scripture and part filter', () => {
  for(const q of ['호브라','Raphael','609','예레미야','페르메이르','13.225.4']) assert.ok(searchStops(d,q).length,q);
  assert.equal(searchStops(d,'예레미야','3').length,0);
});
test('reject traversal and unsafe links', () => {
  for(const path of ['../data/a','/etc/passwd','a/../../b','a\\b','%2e%2e/a','https://bad/a','a?x','a#x']) assert.throws(() => localPath('content/guides/test',path));
  for(const slug of ['../a','a/b','a%2fb','A']) assert.equal(validSlug(slug),false);
  for(const url of ['javascript:alert(1)','data:text/html,x','//bad','file:///etc/passwd']) assert.equal(externalUrl(url),null);
  assert.equal(externalUrl('https://www.jw.org/'),'https://www.jw.org/');
});
test('every scripture has a verified whole-verse WOL quote and preserves original JW link', () => {
  const scriptures = d.stops.flatMap(s => s.scriptures);
  assert.equal(scriptures.length, 42);
  for (const s of scriptures) {
    assert.ok(s.url.startsWith('https://www.jw.org/'));
    assert.match(s.wolUrl, /^https:\/\/wol\.jw\.org\/ko\/wol\/b\/r8\/lp-ko\/nwtsty\/\d+\/\d+#v\d+-\d+-\d+-1$/);
    assert.ok(s.excerpt && s.excerptReference && s.excerptSource && s.excerptChecked);
    assert.ok(!s.excerpt.includes('…'), 'verses are quoted whole');
    const [first, last = first] = s.excerptReference.split(':')[1].split('–').map(Number);
    assert.ok(last - first <= 1);
    assert.equal(new URL(s.wolUrl).pathname,new URL(s.excerptUrl).pathname);
  }
});
test('ChatGPT question names every artwork, stays short and carries no family details', () => {
  for (const s of d.stops) for (const o of s.objects) {
    const text = askText(s, o, ' 왜 만들었어요? '), url = askUrl(text);
    assert.ok(text.includes(o.title) && text.includes(o.accessionNumber) && text.endsWith('질문: 왜 만들었어요?'));
    assert.ok(!/가윤|Eden|undefined|null/.test(askText(s, o)), text);
    assert.equal(new URL(url).searchParams.get('q'), text);
    assert.ok(url.length < 6000, `${s.title} ${url.length}`);
  }
});
