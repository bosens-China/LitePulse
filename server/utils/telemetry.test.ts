import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanReferer,
  computeClientId,
  isBotUserAgent,
  normalizeIngestPayload,
  normalizeUrlPath,
  parseUserAgent,
} from './telemetry.ts';

test('isBotUserAgent filters crawlers on web but allows desktop/cli clients', () => {
  assert.equal(isBotUserAgent('Mozilla/5.0 (compatible; Googlebot/2.1)', 'web'), true);
  assert.equal(isBotUserAgent('curl/8.4.0', 'web'), true);
  assert.equal(isBotUserAgent('python-requests/2.31.0', 'web'), true);
  assert.equal(
    isBotUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36', 'web'),
    false
  );
  // Desktop & CLI apps must never be discarded as web bots
  assert.equal(isBotUserAgent('curl/8.4.0', 'cli'), false);
  assert.equal(isBotUserAgent('python-requests/2.31.0', 'desktop'), false);
});

test('computeClientId uses provided client_id or hashes daily privacy-safe UV id', () => {
  assert.equal(
    computeClientId({
      providedClientId: 'dev-mac-9981',
      projectId: 1,
      ip: '1.2.3.4',
      ua: 'Mozilla/5.0',
      salt: 'salt-a',
    }),
    'dev-mac-9981'
  );

  const day1 = Date.UTC(2026, 4, 10, 10, 0, 0);
  const day1Later = Date.UTC(2026, 4, 10, 22, 30, 0);
  const day2 = Date.UTC(2026, 4, 11, 1, 0, 0);

  const hashA = computeClientId({ projectId: 1, ip: '203.0.113.5', ua: 'Chrome/126', salt: 's1', timestampMs: day1 });
  const hashB = computeClientId({ projectId: 1, ip: '203.0.113.5', ua: 'Chrome/126', salt: 's1', timestampMs: day1Later });
  const hashNextDay = computeClientId({ projectId: 1, ip: '203.0.113.5', ua: 'Chrome/126', salt: 's1', timestampMs: day2 });
  const hashOtherProject = computeClientId({ projectId: 2, ip: '203.0.113.5', ua: 'Chrome/126', salt: 's1', timestampMs: day1 });

  assert.equal(hashA.length, 16);
  assert.equal(hashA, hashB);
  assert.notEqual(hashA, hashNextDay);
  assert.notEqual(hashA, hashOtherProject);
});

test('parseUserAgent accurately extracts OS and browser', () => {
  assert.deepEqual(
    parseUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', 'web'),
    { os: 'macOS', browser: 'Chrome' }
  );
  assert.deepEqual(
    parseUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/126.0.0.0', 'web'),
    { os: 'Windows', browser: 'Edge' }
  );
  assert.deepEqual(
    parseUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile Safari/604.1', 'web'),
    { os: 'iOS', browser: 'Safari' }
  );
  assert.deepEqual(parseUserAgent('WeeklyAI/1.2.0 (macOS)', 'desktop'), { os: 'macOS', browser: 'App' });
});

test('cleanReferer removes own domain and extracts clean hostname', () => {
  assert.equal(cleanReferer('https://www.github.com/user/repo', 'myblog.dev'), 'github.com');
  assert.equal(cleanReferer('https://x.com/post/123', 'myblog.dev'), 'x.com');
  assert.equal(cleanReferer('https://www.myblog.dev/posts/intro', 'myblog.dev'), null);
  assert.equal(cleanReferer('', 'myblog.dev'), null);
});

test('normalizeUrlPath extracts pathname cleanly', () => {
  assert.deepEqual(normalizeUrlPath('https://blog.example.com/posts/hello-world?ref=hn'), {
    path: '/posts/hello-world',
    host: 'blog.example.com',
  });
  assert.deepEqual(normalizeUrlPath('/pricing?plan=pro'), {
    path: '/pricing',
    host: null,
  });
});

test('normalizeIngestPayload supports single, batch, and Postel Law extra fields', () => {
  const single = normalizeIngestPayload({
    app_key: 'lp_0123456789abcdef',
    event: 'ai_chat',
    user_id: 'u_42',
    url: '/chat',
    tokens_used: 850,
    model_name: 'custom-v2',
    props: { plan: 'pro' },
  });

  assert.equal(single.appKey, 'lp_0123456789abcdef');
  assert.equal(single.items.length, 1);
  assert.equal(single.items[0].event_name, 'ai_chat');
  assert.equal(single.items[0].user_id, 'u_42');
  assert.deepEqual(single.items[0].props, {
    plan: 'pro',
    tokens_used: 850,
    model_name: 'custom-v2',
  });

  const batch = normalizeIngestPayload({
    app_key: 'lp_0123456789abcdef',
    platform: 'desktop',
    app_version: '1.2.0',
    events: [
      { event: '$app_start', os: 'macOS' },
      { event: 'export_report', format: 'markdown' },
    ],
  });

  assert.equal(batch.items.length, 2);
  assert.equal(batch.items[0].platform, 'desktop');
  assert.equal(batch.items[0].app_version, '1.2.0');
  assert.equal(batch.items[1].event_name, 'export_report');
  assert.deepEqual(batch.items[1].props, { format: 'markdown' });
});
