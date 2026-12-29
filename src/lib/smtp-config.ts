export interface SmtpConfig {
	host: string;
	port: number;
	secure: boolean;
	user?: string;
	pass?: string;
	fromEmail: string;
}

export function parseSmtpConfig(env: Record<string, string | undefined>): SmtpConfig | null {
	const host = env.SMTP_HOST;
	const fromEmail = env.FROM_EMAIL || env.SMTP_FROM_EMAIL;
	if (!host || !fromEmail) {
		if (env.NODE_ENV === 'production') {
			throw new Error('SMTP requires SMTP_HOST and either FROM_EMAIL or SMTP_FROM_EMAIL');
		}
		return null;
	}

	const port = Number(env.SMTP_PORT || '465');
	const secure = env.SMTP_SECURE === 'true' || (env.SMTP_SECURE !== 'false' && port === 465);
	return { host, port, secure, user: env.SMTP_USER, pass: env.SMTP_PASS, fromEmail };
}

export function extractEmailAddress(fromEmail: string): string {
	return (fromEmail.match(/<([^>]+)>/)?.[1] ?? fromEmail).trim();
}

export function buildFromHeader(fromEmail: string, fromName?: string): string {
	const name = fromName?.replace(/["<>\\\r\n]/g, '').trim();
	if (!name) return fromEmail;
	return `"${name}" <${extractEmailAddress(fromEmail)}>`;
}
