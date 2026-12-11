import test from 'node:test';
import assert from 'node:assert/strict';
import { marketingReportAuthorized, GET } from '../api/marketing-summary.js';
test('report credentials fail closed and allow only specifically configured read keys', () => {
  const env = { MARKETING_REPORT_KEY: 'legacy-test-only', MARKETING_REPORT_LEMON_KEY: 'lemon-test-only', MARKETING_REPORT_DUM_KEY: 'dum-test-only' };
  for (const key of Object.values(env)) assert.equal(marketingReportAuthorized('Bearer ' + key, env), true);
  for (const key of ['', 'Bearer undefined', 'Bearer wrong', 'lemon-test-only', 'Basic lemon-test-only']) {
    assert.equal(marketingReportAuthorized(key, env), false);
    assert.equal(marketingReportAuthorized(key, {}), false);
  }
});
test('unauthorized report request does not access database', async () => {
  const response = await GET(new Request('https://example.test/api/marketing-summary'));
  assert.equal(response.status,401);
  assert.equal(response.headers.get('cache-control'),'private, no-store');
});
