import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { safeFetch, parseSourceUrl } from '../../scripts/lib/safe-fetch.mjs';

const ok = (body = 'hi', type = 'text/html') => new Response(body, { status: 200, headers: { 'content-type': type } });
const noDns = async () => {};

describe('safeFetch (SSRF guard)', () => {
  it('only accepts public https URLs', () => {
    assert.ok(parseSourceUrl('https://example.com/a'));
    for (const bad of ['http://example.com', 'ftp://example.com', 'https://localhost/x', 'https://127.0.0.1/', 'https://10.1.2.3/',
      'https://169.254.169.254/latest/meta-data', 'https://user:pw@example.com/', 'https://[::1]/', '', null, 'garbage']) {
      assert.equal(parseSourceUrl(bad), null, String(bad));
    }
  });

  it('refuses private targets without making a request', async () => {
    let calls = 0;
    const fetchImpl = async () => { calls += 1; return ok(); };
    await assert.rejects(safeFetch('https://192.168.1.1/x', { fetchImpl }), /refused/);
    await assert.rejects(safeFetch('http://example.com/x', { fetchImpl, assertHost: noDns }), /refused/);
    assert.equal(calls, 0);
  });

  it('refuses a hostname that resolves to a private address', async () => {
    const assertHost = async () => { throw new Error('blocked address'); };
    await assert.rejects(safeFetch('https://sneaky.example/x', { fetchImpl: async () => ok(), assertHost }), /blocked address/);
  });

  it('checks every redirect hop', async () => {
    const fetchImpl = async () => new Response(null, { status: 302, headers: { location: 'https://169.254.169.254/' } });
    await assert.rejects(safeFetch('https://example.com/x', { fetchImpl, assertHost: noDns }), /refused: redirect/);
  });

  it('follows a safe redirect and caps redirect chains', async () => {
    let n = 0;
    const hop = async () => (n++ === 0 ? new Response(null, { status: 301, headers: { location: '/b' } }) : ok('done'));
    const res = await safeFetch('https://example.com/a', { fetchImpl: hop, assertHost: noDns });
    assert.equal(res.buffer.toString(), 'done');
    assert.equal(res.url, 'https://example.com/b');
    const loop = async () => new Response(null, { status: 302, headers: { location: '/again' } });
    await assert.rejects(safeFetch('https://example.com/a', { fetchImpl: loop, assertHost: noDns, maxRedirects: 2 }), /too many redirects/);
  });

  it('enforces content type, size, and HTTP status', async () => {
    await assert.rejects(safeFetch('https://example.com/a', { fetchImpl: async () => ok('x', 'application/zip'), assertHost: noDns, allowedTypes: /^image\// }), /content-type/);
    await assert.rejects(safeFetch('https://example.com/a', { fetchImpl: async () => ok('x'.repeat(100)), assertHost: noDns, maxBytes: 10 }), /too large/);
    await assert.rejects(safeFetch('https://example.com/a', { fetchImpl: async () => new Response('no', { status: 500 }), assertHost: noDns }), /HTTP 500/);
  });
});