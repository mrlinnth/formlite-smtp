import { env } from '$env/dynamic/private';
import { extractEmailAddress, parseSmtpConfig, type SmtpConfig } from './smtp-config';

export type { SmtpConfig } from './smtp-config';

export function isDevelopment(): boolean {
	return env.NODE_ENV !== 'production';
}

let smtpConfig: SmtpConfig | null | undefined;

export function getSmtpConfig(): SmtpConfig | null {
	if (smtpConfig === undefined) smtpConfig = parseSmtpConfig(env);
	return smtpConfig;
}

export function emailEnabled(): boolean {
	return getSmtpConfig() !== null;
}

export function getFromEmailAddress(): string {
	return extractEmailAddress(env.FROM_EMAIL || env.SMTP_FROM_EMAIL || '');
}
