import { extname } from 'node:path';
import type { EmailAttachment } from '../email';

export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
export const MAX_TOTAL_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_FILES_PER_SUBMISSION = 5;

export const MIME_TYPE_BY_EXTENSION: ReadonlyMap<string, string> = new Map([
	['.jpg', 'image/jpeg'],
	['.jpeg', 'image/jpeg'],
	['.png', 'image/png'],
	['.gif', 'image/gif'],
	['.webp', 'image/webp'],
	['.pdf', 'application/pdf'],
	['.doc', 'application/msword'],
	['.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
	['.xls', 'application/vnd.ms-excel'],
	['.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
	['.ppt', 'application/vnd.ms-powerpoint'],
	['.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
	['.csv', 'text/csv'],
	['.txt', 'text/plain']
]);

export interface UploadedFileMeta {
	field: string;
	filename: string;
	contentType: string;
	size: number;
}

export type UploadExtractionResult =
	| { ok: true; attachments: EmailAttachment[]; files: UploadedFileMeta[] }
	| { ok: false; status: 400 | 413; error: string };

export async function extractUploadedFiles(formData: FormData): Promise<UploadExtractionResult> {
	const uploads: { file: File; meta: UploadedFileMeta }[] = [];
	let totalSize = 0;

	for (const [field, file] of formData) {
		if (typeof file === 'string' || (file.size === 0 && !file.name)) continue;

		if (uploads.length === MAX_FILES_PER_SUBMISSION) {
			return { ok: false, status: 400, error: 'A submission can contain up to 5 files' };
		}
		if (file.size > MAX_FILE_SIZE_BYTES) {
			return { ok: false, status: 413, error: 'Each file must be 5 MB or smaller' };
		}
		totalSize += file.size;
		if (totalSize > MAX_TOTAL_UPLOAD_BYTES) {
			return { ok: false, status: 413, error: 'Total file size must be 10 MB or smaller' };
		}

		const filename = file.name.replace(/[\x00-\x1f\x7f-\x9f]/g, '').split(/[/\\]/).pop() ?? '';
		const contentType = MIME_TYPE_BY_EXTENSION.get(extname(filename).toLowerCase());
		if (!contentType || (file.type !== contentType && file.type !== 'application/octet-stream')) {
			return { ok: false, status: 400, error: 'Unsupported file type or extension' };
		}

		uploads.push({ file, meta: { field, filename, contentType, size: file.size } });
	}

	const attachments: EmailAttachment[] = [];
	for (const { file, meta } of uploads) {
		attachments.push({
			filename: meta.filename,
			content: Buffer.from(await file.arrayBuffer()),
			contentType: meta.contentType
		});
	}
	return { ok: true, attachments, files: uploads.map(({ meta }) => meta) };
}
