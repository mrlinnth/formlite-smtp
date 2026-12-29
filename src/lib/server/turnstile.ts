export const TURNSTILE_FIELD = 'cf-turnstile-response';

export interface TurnstileResult {
	ok: boolean;
	errorCodes?: string[];
}

export function getTurnstileSecret(): string | null {
	return process.env.TURNSTILE_SECRET_KEY?.trim() || null;
}

export async function verifyTurnstileToken({
	secret,
	token,
	remoteIp,
	fetchImpl = fetch
}: {
	secret: string;
	token: string | null | undefined;
	remoteIp?: string | null;
	fetchImpl?: typeof fetch;
}): Promise<TurnstileResult> {
	if (!token || !token.trim()) {
		return { ok: false, errorCodes: ['missing-input-response'] };
	}

	const body = new URLSearchParams({ secret, response: token });
	if (remoteIp) {
		body.set('remoteip', remoteIp);
	}

	const verificationError = { ok: false, errorCodes: ['verification-error'] };
	try {
		const response = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body,
			signal: AbortSignal.timeout(5000)
		});
		if (response.status !== 200) {
			return verificationError;
		}

		const result: unknown = await response.json();
		if (!result || typeof result !== 'object' || !('success' in result) || typeof result.success !== 'boolean') {
			return verificationError;
		}
		if (result.success) {
			return { ok: true };
		}

		const errorCodes = 'error-codes' in result ? result['error-codes'] : undefined;
		if (Array.isArray(errorCodes) && errorCodes.every((code) => typeof code === 'string')) {
			return { ok: false, errorCodes };
		}
		return { ok: false };
	} catch {
		return verificationError;
	}
}
