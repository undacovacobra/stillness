import { timingSafeEqual } from 'node:crypto';
import { readMarketingSummary, readMarketingEvents } from '../lib/member-store.js';

export function marketingReportAuthorized(authorization, env = process.env) {
  const keys = [env.MARKETING_REPORT_KEY, env.MARKETING_REPORT_LEMON_KEY, env.MARKETING_REPORT_DUM_KEY]
    .filter(key => typeof key === 'string' && key.length > 0);
  const received = Buffer.from(authorization || '');
  return keys.some(key => {
    const expected = Buffer.from('Bearer ' + key);
    return expected.length === received.length && timingSafeEqual(expected, received);
  });
}

export async function GET(request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!marketingReportAuthorized(request.headers.get('authorization'))) {
    return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  }
  try {
    const [channels, events] = await Promise.all([readMarketingSummary(), readMarketingEvents()]);
    return Response.json({ periodDays: 7, channels, events }, { headers });
  } catch {
    return Response.json({ error: 'Marketing report unavailable' }, { status: 503, headers });
  }
}
