import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMarketingTouch, startMarketingTracking, markMarketingClaimed } from '../public/campaign-attribution.js';

const cases = [
  ['tiktok', 'sunday_scary', 'tt_demo_01', '/welcome'],
  ['reddit', 'maker_feedback', 'rd_test_01', '/meditations/after-work-reset'],
  ['pinterest', 'workday', 'pin_test_01', '/meditations/sleep-racing-mind'],
  ['youtube', 'non_bedtime', 'yt_test_01', '/welcome'],
];
const storage = () => {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
};

for (const [source, campaign, content, entry] of cases) {
  test(`mock browser journey: ${source}/${campaign}`, t => {
    const originals = new Map(['window', 'location', 'document', 'fetch'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
    t.after(() => {
      for (const [key, descriptor] of originals) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete globalThis[key];
      }
    });
    globalThis.window = { localStorage: storage(), sessionStorage: storage() };
    const origin = 'https://preview.example.test';
    const setLocation = url => { globalThis.location = new URL(url, origin); };
    let href = '/?app=1&entry=signup';
    globalThis.document = { querySelectorAll: () => [{ getAttribute: () => href, setAttribute: (_key, value) => { href = value; } }] };
    const calls = [];
    globalThis.fetch = async (_url, options) => {
      calls.push(JSON.parse(options.body));
      return new Response('{"recorded":true}', { status: 200 });
    };
    const dimensions = { source, medium: 'organic', campaign, content };
    const query = new URLSearchParams(Object.entries(dimensions).map(([key, value]) => ['utm_' + key, value]));
    setLocation(entry + '?' + query);
    const first = startMarketingTracking({ fallback: { source: 'stillness_sample', campaign: 'after_work' }, rewriteLinks: true });
    const destination = new URL(href, origin);
    for (const [key, value] of Object.entries(dimensions)) assert.equal(destination.searchParams.get('utm_' + key), value);
    assert.equal(destination.searchParams.get('entry'), 'signup');
    setLocation(href);
    assert.deepEqual(normalizeMarketingTouch(startMarketingTracking()), normalizeMarketingTouch(first));
    // A new tab has fresh sessionStorage; localStorage persists on the same origin.
    globalThis.window.sessionStorage = storage();
    setLocation('/?flow=signup&code=synthetic-test-code');
    const callback = startMarketingTracking();
    assert.deepEqual(normalizeMarketingTouch(callback), normalizeMarketingTouch(first));
    assert.equal(calls.length, 3);
    for (const call of calls) {
      assert.equal(call.action, 'campaign-landing');
      assert.deepEqual(call.attribution, normalizeMarketingTouch(first));
      assert.equal(JSON.stringify(call).includes('synthetic-test-code'), false);
    }
    markMarketingClaimed(callback);
    assert.equal(startMarketingTracking(), null);
    assert.equal(calls.length, 3);
  });
}
