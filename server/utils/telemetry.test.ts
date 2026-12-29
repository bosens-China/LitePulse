import { describe, expect, it } from 'vitest';
import {
  classifyReferer,
  cleanReferer,
  computeClientId,
  detectDeviceType,
  isBotUserAgent,
  isOriginAllowed,
  normalizeArch,
  normalizeIngestPayload,
  normalizeUrlPath,
  parseUserAgent,
} from './telemetry.ts';

describe('telemetry utilities', () => {
  it('filters crawlers on web but allows desktop/cli clients', () => {
    expect(isBotUserAgent('Mozilla/5.0 (compatible; Googlebot/2.1)', 'web')).toBe(true);
    expect(isBotUserAgent('curl/8.4.0', 'web')).toBe(true);
    expect(isBotUserAgent('python-requests/2.31.0', 'web')).toBe(true);
    expect(
      isBotUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
        'web'
      )
    ).toBe(false);
    expect(isBotUserAgent('curl/8.4.0', 'cli')).toBe(false);
    expect(isBotUserAgent('python-requests/2.31.0', 'desktop')).toBe(false);
  });

  it('uses provided client_id or hashes daily privacy-safe UV id', () => {
    expect(
      computeClientId({
        providedClientId: 'dev-mac-9981',
        projectId: 1,
        ip: '1.2.3.4',
        ua: 'Mozilla/5.0',
        salt: 'salt-a',
      })
    ).toBe('dev-mac-9981');

    const day1 = Date.UTC(2026, 4, 10, 10, 0, 0);
    const day1Later = Date.UTC(2026, 4, 10, 22, 30, 0);
    const day2 = Date.UTC(2026, 4, 11, 1, 0, 0);

    const hashA = computeClientId({
      projectId: 1,
      ip: '203.0.113.5',
      ua: 'Chrome/126',
      salt: 's1',
      timestampMs: day1,
    });
    const hashB = computeClientId({
      projectId: 1,
      ip: '203.0.113.5',
      ua: 'Chrome/126',
      salt: 's1',
      timestampMs: day1Later,
    });
    const hashNextDay = computeClientId({
      projectId: 1,
      ip: '203.0.113.5',
      ua: 'Chrome/126',
      salt: 's1',
      timestampMs: day2,
    });
    const hashOtherProject = computeClientId({
      projectId: 2,
      ip: '203.0.113.5',
      ua: 'Chrome/126',
      salt: 's1',
      timestampMs: day1,
    });

    expect(hashA).toHaveLength(16);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashNextDay);
    expect(hashA).not.toBe(hashOtherProject);
  });

  it('accurately extracts OS and browser from UA', () => {
    expect(
      parseUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'web'
      )
    ).toEqual({ os: 'macOS', browser: 'Chrome' });
    expect(
      parseUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/126.0.0.0',
        'web'
      )
    ).toEqual({ os: 'Windows', browser: 'Edge' });
    expect(
      parseUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile Safari/604.1',
        'web'
      )
    ).toEqual({ os: 'iOS', browser: 'Safari' });
    expect(parseUserAgent('WeeklyAI/1.2.0 (macOS)', 'desktop')).toEqual({
      os: 'macOS',
      browser: 'App',
    });
  });

  it('cleans referer by removing own domain', () => {
    expect(cleanReferer('https://www.github.com/user/repo', 'myblog.dev')).toBe('github.com');
    expect(cleanReferer('https://x.com/post/123', 'myblog.dev')).toBe('x.com');
    expect(cleanReferer('https://www.myblog.dev/posts/intro', 'myblog.dev')).toBeNull();
    expect(cleanReferer('', 'myblog.dev')).toBeNull();
  });

  it('normalizes URL paths and preserves hash routes while dropping bare #', () => {
    expect(normalizeUrlPath('https://blog.example.com/posts/hello-world?ref=hn')).toEqual({
      path: '/posts/hello-world',
      host: 'blog.example.com',
    });
    expect(normalizeUrlPath('/pricing?plan=pro')).toEqual({ path: '/pricing', host: null });
    expect(normalizeUrlPath('/#/settings?tab=billing')).toEqual({
      path: '/#/settings',
      host: null,
    });
    expect(normalizeUrlPath('https://app.example.com/#/lessons/1?ref=home')).toEqual({
      path: '/#/lessons/1',
      host: 'app.example.com',
    });
    expect(normalizeUrlPath('/#')).toEqual({ path: '/', host: null });
    expect(normalizeUrlPath('https://app.example.com/#')).toEqual({
      path: '/',
      host: 'app.example.com',
    });
  });

  it('supports single, batch, and Postel Law extra fields', () => {
    const single = normalizeIngestPayload({
      app_key: 'lp_0123456789abcdef',
      event: 'ai_chat',
      user_id: 'u_42',
      url: '/chat',
      tokens_used: 850,
      model_name: 'custom-v2',
      props: { plan: 'pro' },
    });

    expect(single.appKey).toBe('lp_0123456789abcdef');
    expect(single.items).toHaveLength(1);
    expect(single.items[0].event_name).toBe('ai_chat');
    expect(single.items[0].user_id).toBe('u_42');
    expect(single.items[0].props).toEqual({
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

    expect(batch.items).toHaveLength(2);
    expect(batch.items[0].platform).toBe('desktop');
    expect(batch.items[0].app_version).toBe('1.2.0');
    expect(batch.items[1].event_name).toBe('export_report');
    expect(batch.items[1].props).toEqual({ format: 'markdown' });
  });

  it('classifies referers, detects device types, normalizes arch/UTM, and checks allowed_origins', () => {
    expect(classifyReferer(null)).toBe('direct');
    expect(classifyReferer('chatgpt.com')).toBe('ai');
    expect(classifyReferer('claude.ai')).toBe('ai');
    expect(classifyReferer('google.com')).toBe('search');
    expect(classifyReferer('github.com')).toBe('social_community');
    expect(classifyReferer('news.ycombinator.com')).toBe('social_community');
    expect(classifyReferer('indieblog.example')).toBe('referral');

    expect(
      detectDeviceType(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Mobile Safari/604.1',
        'web'
      )
    ).toBe('mobile');
    expect(detectDeviceType('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)', 'web')).toBe('tablet');
    expect(
      detectDeviceType('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/126.0', 'web')
    ).toBe('desktop');

    expect(normalizeArch('x86_64')).toBe('x64');
    expect(normalizeArch('aarch64')).toBe('arm64');
    expect(normalizeArch('arm64')).toBe('arm64');

    expect(isOriginAllowed('https://app.example.com', undefined, ['https://app.example.com'])).toBe(
      true
    );
    expect(isOriginAllowed('http://localhost:5173', undefined, ['https://app.example.com'])).toBe(
      false
    );
    expect(isOriginAllowed('https://sub.example.com', undefined, ['*.example.com'])).toBe(true);
    expect(isOriginAllowed('https://evil-example.com', undefined, ['*.example.com'])).toBe(false);

    const withUtm = normalizeIngestPayload({
      app_key: 'lp_0123456789abcdef',
      event: '$pageview',
      url: 'https://example.com/landing?utm_source=v2ex&utm_medium=post&utm_campaign=launch',
      arch: 'x86_64',
      duration_ms: 4200,
      session_id: 's_abc123',
      sdk_version: '0.2.0',
    });
    expect(withUtm.items[0]).toMatchObject({
      utm_source: 'v2ex',
      utm_medium: 'post',
      utm_campaign: 'launch',
      arch: 'x64',
      duration_ms: 4200,
      session_id: 's_abc123',
      sdk_version: '0.2.0',
    });
  });
});
