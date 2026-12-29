import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFromHeader, extractEmailAddress, parseSmtpConfig } from '../src/lib/smtp-config.ts';

const resend = {
	SMTP_HOST: 'smtp.resend.com',
	SMTP_USER: 'resend',
	SMTP_PASS: 're_your_api_key',
	FROM_EMAIL: 'forms@example.com'
};

test('Resend settings default to port 465 and implicit TLS', () => {
	assert.deepEqual(parseSmtpConfig(resend), {
		host: 'smtp.resend.com',
		port: 465,
		secure: true,
		user: 'resend',
		pass: 're_your_api_key',
		fromEmail: 'forms@example.com'
	});
});

test('port 587 disables implicit TLS by default', () => {
	const config = parseSmtpConfig({ ...resend, SMTP_PORT: '587' });
	assert.equal(config?.port, 587);
	assert.equal(config?.secure, false);
});

test('explicit SMTP_SECURE overrides the port default', () => {
	assert.equal(parseSmtpConfig({ ...resend, SMTP_SECURE: 'false' })?.secure, false);
	assert.equal(
		parseSmtpConfig({ ...resend, SMTP_PORT: '587', SMTP_SECURE: 'true' })?.secure,
		true
	);
});

test('FROM_EMAIL takes priority over SMTP_FROM_EMAIL', () => {
	const env = { ...resend, SMTP_FROM_EMAIL: 'fallback@example.com' };
	assert.equal(parseSmtpConfig(env)?.fromEmail, resend.FROM_EMAIL);
	assert.equal(parseSmtpConfig({ ...env, FROM_EMAIL: '' })?.fromEmail, env.SMTP_FROM_EMAIL);
});

test('missing host or sender gives null outside production and an error in production', () => {
	for (const env of [{ FROM_EMAIL: resend.FROM_EMAIL }, { SMTP_HOST: resend.SMTP_HOST }]) {
		assert.equal(parseSmtpConfig(env), null);
		assert.throws(() => parseSmtpConfig({ ...env, NODE_ENV: 'production' }), /SMTP_HOST.*FROM_EMAIL/);
	}
});

test('buildFromHeader strips line breaks and quotes from the display name', () => {
	assert.equal(
		buildFromHeader('Old Name <forms@example.com>', ' "New\r\n Name" '),
		'"New Name" <forms@example.com>'
	);
	assert.equal(buildFromHeader('Old Name <forms@example.com>'), 'Old Name <forms@example.com>');
});

test('extractEmailAddress accepts bare addresses and addresses with a display name', () => {
	assert.equal(extractEmailAddress(' forms@example.com '), 'forms@example.com');
	assert.equal(extractEmailAddress('Formlite <forms@example.com>'), 'forms@example.com');
	assert.equal(extractEmailAddress(''), '');
});
