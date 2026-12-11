import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMarketingTouch, selectMarketingTouch, propagateMarketingTouch } from '../public/campaign-attribution.js';
const id = '78a423d2-ecf6-4f0d-99bb-f61f58d94917';
const nextId = '96200626-06c5-4fd6-8b61-754041f2183a';
const now = 1797000000000;
const base = 'https://example.test/meditations/after-work-reset';
for (const [source, campaign] of [['tiktok','sunday_scary'],['reddit','maker_feedback'],['pinterest','workday'],['youtube','bedtime'],['instagram','focus'],['facebook','spring'],['x','launch'],['producthunt','launch_2']]) {
  test('preserves full first touch for ' + source, () => {
    const first = selectMarketingTouch(null, { source, medium:'organic', campaign, content:'clip-42' }, null, now, () => id);
    assert.equal(first.source, source);
    assert.equal(first.campaign, campaign);
    assert.equal(first.medium, 'organic');
    assert.equal(first.content, 'clip-42');
    const href = propagateMarketingTouch('/?app=1&entry=signup&utm_source=stillness_sample&utm_campaign=after_work&utm_content=workday_watch_page', base, first);
    const url = new URL(href, base);
    assert.equal(url.searchParams.get('utm_source'), source);
    assert.equal(url.searchParams.get('utm_campaign'), campaign);
    assert.equal(url.searchParams.get('utm_content'), 'clip-42');
    assert.equal(url.searchParams.get('entry'), 'signup');
    // A return from email verification has no UTMs but retains local first-touch storage.
    const callback = selectMarketingTouch(JSON.parse(JSON.stringify(first)), {}, null, now + 1000, () => nextId);
    assert.deepEqual(normalizeMarketingTouch(callback), normalizeMarketingTouch(first));
    const later = selectMarketingTouch(first, { source:'stillness_sample', campaign:'after_work' }, null, now + 2000, () => nextId);
    assert.equal(later.id, first.id);
    assert.equal(later.source, source);
    assert.equal(later.campaign, campaign);
  });
}
test('does not send attribution to external links or overwrite a claimed touch', () => {
  const first = selectMarketingTouch(null,{source:'tiktok',campaign:'custom'},null,now,()=>id);
  assert.equal(propagateMarketingTouch('https://www.youtube.com/watch?v=x',base,first),'https://www.youtube.com/watch?v=x');
  assert.equal(propagateMarketingTouch('/?app=1',base,{...first,claimed:true}),'/?app=1');
});
test('fallback is provisional; expired or invalid data is not carried', () => {
  const fallback = selectMarketingTouch(null,{}, {source:'stillness_sample',campaign:'after_work'},now,()=>id);
  const tagged = selectMarketingTouch(fallback,{source:'reddit',campaign:'new'},null,now+1,()=>nextId);
  assert.equal(tagged.source,'reddit');
  assert.equal(tagged.id,nextId);
  assert.equal(selectMarketingTouch(tagged,{},null,now+31*86400000,()=>id),null);
  assert.equal(normalizeMarketingTouch({id,source:'unknown'}),null);
  assert.equal(normalizeMarketingTouch({id,source:'tiktok',content:'x'.repeat(201)}),null);
});
