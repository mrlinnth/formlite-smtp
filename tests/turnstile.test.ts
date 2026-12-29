import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyTurnstileToken } from '../src/lib/server/turnstile.ts';

const secret = 'test-secret';
const token = 'test-token';
const verificationError = { ok: false, errorCodes: ['verification-error'] };

test('rejects missing and blank tokens without calling fetch', async () => {
	for (const token of [undefined, null, '', ' \t\n']) {
		const fetchImpl = test.mock.fn<typeof fetch>();
		assert.deepEqual(await verifyTurnstileToken({ secret, token, fetchImpl }), {
			ok: false,
			errorCodes: ['missing-input-response']
		});
		assert.equal(fetchImpl.mock.callCount(), 0);
	}
});

test('posts the secret, token, and client IP and accepts a successful response', async () => {
	const remoteIp = '203.0.113.12';
	const fetchImpl = test.mock.fn<typeof fetch>(async () => Response.json({ success: true }));

	assert.deepEqual(await verifyTurnstileToken({ secret, token, remoteIp, fetchImpl }), { ok: true });
	assert.equal(fetchImpl.mock.callCount(), 1);
	const [url, init] = fetchImpl.mock.calls[0].arguments;
	assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
	assert.equal(init?.method, 'POST');
	assert.equal(new Headers(init?.headers).get('Content-Type'), 'application/x-www-form-urlencoded');
	assert.ok(init?.body instanceof URLSearchParams);
	assert.deepEqual(Object.fromEntries(init.body), { secret, response: token, remoteip: remoteIp });
	assert.ok(init.signal instanceof AbortSignal);
});

test('returns Cloudflare error codes when verification fails', async () => {
	const fetchImpl: typeof fetch = async () =>
		Response.json({ success: false, 'error-codes': ['invalid-input-response'] });
	assert.deepEqual(await verifyTurnstileToken({ secret, token, fetchImpl }), {
		ok: false,
		errorCodes: ['invalid-input-response']
	});
});

test('rejects non-200 HTTP responses', async () => {
	const fetchImpl: typeof fetch = async () => Response.json({ success: true }, { status: 503 });
	assert.deepEqual(await verifyTurnstileToken({ secret, token, fetchImpl }), verificationError);
});

test('rejects network errors', async () => {
	const fetchImpl: typeof fetch = async () => {
		throw new Error('Network unavailable');
	};
	assert.deepEqual(await verifyTurnstileToken({ secret, token, fetchImpl }), verificationError);
});

test('rejects malformed responses', async () => {
	for (const body of ['not JSON', 'null', '{"success":"true"}']) {
		const fetchImpl: typeof fetch = async () => new Response(body);
		assert.deepEqual(await verifyTurnstileToken({ secret, token, fetchImpl }), verificationError);
	}
});
