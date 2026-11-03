/**
 * Unit tests for the listing-preview Netlify Function (no network: fetch is mocked,
 * public hosts are written as IP literals so no DNS lookup happens).
 * Run: node --test tests/crm/listing-preview.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import handler, { extractImage, fetchPreview, isBlockedAddress, parsePublicUrl } from '../../netlify/functions/listing-preview.mjs';

const PUBLIC = 'http://93.184.216.34';

const page = (head, init = {}) =>
  new Response(`<html><head>${head}</head><body>hi</body></html>`, { status: 200, headers: { 'content-type': 'text/html' }, ...init });

describe('listing-preview: address and URL safety', () => {
  it('blocks private, loopback, link-local and metadata addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', '224.0.0.1']) {
      assert.equal(isBlockedAddress(ip), true, ip);
    }
    for (const ip of ['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:4700:4700::1111']) assert.equal(isBlockedAddress(ip), false, ip);
    assert.equal(isBlockedAddress('not-an-ip'), true);
  });

  it('only accepts public http(s) URLs', () => {
    assert.ok(parsePublicUrl('https://example.com/a'));
    assert.ok(parsePublicUrl(`${PUBLIC}/x`));
    for (const bad of ['', 'ftp://example.com', 'file:///etc/passwd', 'javascript:alert(1)', 'http://localhost/x', 'http://foo.localhost/', 'http://127.0.0.1/', 'http://[::1]/', 'http://192.168.0.5/', 'http://user:pw@example.com/', 'http://printer.local/', 'http://svc.internal/', 'nonsense']) {
      assert.equal(parsePublicUrl(bad), null, bad);
    }
  });
});

describe('listing-preview: image extraction', () => {
  it('prefers og:image, falls back to twitter:image, resolves relative URLs', () => {
    assert.equal(extractImage('<meta property="og:image" content="https://cdn.test/a.jpg">', 'https://x.test/p'), 'https://cdn.test/a.jpg');
    assert.equal(extractImage('<meta name="twitter:image" content="/img/b.jpg">', 'https://x.test/p/1'), 'https://x.test/img/b.jpg');
    assert.equal(extractImage('<meta content="https://cdn.test/c.jpg" property="og:image"/>', 'https://x.test'), 'https://cdn.test/c.jpg');
    assert.equal(extractImage('<meta property="og:title" content="Nope">', 'https://x.test'), null);
    assert.equal(extractImage('<meta property="og:image" content="javascript:alert(1)">', 'https://x.test'), null);
  });
});

describe('listing-preview: fetchPreview', () => {
  it('returns the image of a public page', async () => {
    const result = await fetchPreview(`${PUBLIC}/home`, async () => page('<meta property="og:image" content="https://cdn.test/h.jpg">'));
    assert.equal(result.status, 200);
    assert.equal(result.body.image, 'https://cdn.test/h.jpg');
  });

  it('rejects bad and private URLs without fetching', async () => {
    let called = 0;
    const spy = async () => { called += 1; return page(''); };
    for (const bad of ['http://127.0.0.1/', 'http://169.254.169.254/latest/meta-data', 'ftp://x.test', '']) {
      const r = await fetchPreview(bad, spy);
      assert.equal(r.status, 400, bad);
      assert.equal(r.body.image, null);
    }
    assert.equal(called, 0);
  });

  it('blocks a redirect to a private address', async () => {
    let calls = 0;
    const r = await fetchPreview(`${PUBLIC}/r`, async () => {
      calls += 1;
      return new Response(null, { status: 302, headers: { location: 'http://10.0.0.5/admin' } });
    });
    assert.equal(r.body.image, null);
    assert.equal(calls, 1, 'second hop never fetched');
  });

  it('follows a public redirect', async () => {
    let calls = 0;
    const r = await fetchPreview(`${PUBLIC}/r`, async (url) => {
      calls += 1;
      return calls === 1
        ? new Response(null, { status: 301, headers: { location: '/final' } })
        : page(`<meta property="og:image" content="https://cdn.test/${new URL(url).pathname.slice(1)}.jpg">`);
    });
    assert.equal(r.body.image, 'https://cdn.test/final.jpg');
  });

  it('gives up after too many redirects', async () => {
    const r = await fetchPreview(`${PUBLIC}/loop`, async () => new Response(null, { status: 302, headers: { location: '/loop' } }));
    assert.equal(r.body.image, null);
  });

  it('returns null for blocked sites, non-HTML and fetch errors', async () => {
    assert.equal((await fetchPreview(`${PUBLIC}/a`, async () => new Response('no', { status: 403 }))).body.image, null);
    assert.equal((await fetchPreview(`${PUBLIC}/b`, async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }))).body.image, null);
    assert.equal((await fetchPreview(`${PUBLIC}/c`, async () => { throw new Error('boom'); })).body.image, null);
  });

  it('reads only a limited amount of a huge page', async () => {
    const filler = 'x'.repeat(2 * 1024 * 1024);
    const r = await fetchPreview(`${PUBLIC}/big`, async () => new Response(`<html><head>${filler}<meta property="og:image" content="https://cdn.test/late.jpg"></head></html>`, { headers: { 'content-type': 'text/html' } }));
    assert.equal(r.body.image, null, 'image after the 512 KB limit is ignored');
  });

  it('default handler returns JSON and 400 for a missing url', async () => {
    const res = await handler(new Request('https://site.test/.netlify/functions/listing-preview?url=http://127.0.0.1/'));
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { image: null, error: 'bad_url' });
  });
});
