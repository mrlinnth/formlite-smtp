import nodemailer from 'nodemailer';
import { getSmtpConfig, type SmtpConfig } from './email-config';
import { buildFromHeader } from './smtp-config';

export { buildFromHeader } from './smtp-config';

export interface SendEmailResult {
	success: boolean;
	error?: string;
}

export interface MultiRecipientResult {
	email: string;
	success: boolean;
	error?: string;
}

export interface EmailAttachment {
	filename: string;
	content: Buffer;
	contentType: string;
}

export interface EmailMessage {
	subject: string;
	text: string;
	html?: string;
	replyTo?: string;
	// Overrides the display name while keeping the configured sender address.
	fromName?: string;
	attachments?: EmailAttachment[];
}

let transporter: nodemailer.Transporter | undefined;

function getTransporter({ host, port, secure, user, pass }: SmtpConfig): nodemailer.Transporter {
	transporter ??= nodemailer.createTransport({
		host,
		port,
		secure,
		auth: user || pass ? { user, pass } : undefined,
		disableFileAccess: true,
		disableUrlAccess: true
	});
	return transporter;
}

function logDevEmail(to: string, message: EmailMessage): void {
	const bodyPreview = message.text.length > 200 ? message.text.substring(0, 200) + '...' : message.text;
	console.log('[DEV] Email would be sent:');
	console.log(`  To: ${to}`);
	if (message.fromName) {
		console.log(`  From name: ${message.fromName}`);
	}
	console.log(`  Subject: ${message.subject}`);
	if (message.replyTo) {
		console.log(`  Reply-To: ${message.replyTo}`);
	}
	console.log(`  Body: ${bodyPreview}`);
	if (message.attachments?.length) {
		const names = message.attachments.map(({ filename }) => filename);
		console.log(`  Attachments (${names.length}): ${names.join(', ')}`);
	}
}

export async function sendEmail(to: string, message: EmailMessage): Promise<SendEmailResult> {
	const config = getSmtpConfig();
	if (!config) {
		logDevEmail(to, message);
		return { success: true };
	}

	try {
		await getTransporter(config).sendMail({
			from: buildFromHeader(config.fromEmail, message.fromName),
			to,
			subject: message.subject,
			text: message.text,
			html: message.html,
			replyTo: message.replyTo,
			attachments: message.attachments
		});
		return { success: true };
	} catch (err) {
		const message = err instanceof Error ? err.message : 'Unknown error';
		console.error(`[Email] Failed to send email: ${message}`);
		return { success: false, error: `Failed to send email: ${message}` };
	}
}

export async function sendToRecipients(
	to: string[],
	message: EmailMessage,
	label: string
): Promise<MultiRecipientResult[]> {
	const results: MultiRecipientResult[] = [];

	for (const email of to) {
		const result = await sendEmail(email, message);
		results.push({ email, ...result });

		if (result.success) {
			console.log(`[Email] Successfully sent ${label} to ${email}`);
		} else {
			console.error(`[Email] Failed to send ${label} to ${email}: ${result.error}`);
		}
	}

	return results;
}
