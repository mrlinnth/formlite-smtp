import test from 'node:test';
import assert from 'node:assert/strict';
import {
	extractUploadedFiles,
	MAX_FILES_PER_SUBMISSION,
	MAX_FILE_SIZE_BYTES
} from '../src/lib/server/uploads.ts';

test('ignores text fields and empty file inputs', async () => {
	const formData = new FormData();
	formData.append('name', 'Visitor');
	formData.append('attachment', new File([], '', { type: 'application/octet-stream' }));

	assert.deepEqual(await extractUploadedFiles(formData), {
		ok: true,
		attachments: [],
		files: []
	});
});

test('extracts attachment bytes and metadata for supported files', async () => {
	const formData = new FormData();
	const entries = [
		{ field: 'photo', filename: 'photo.JPG', contentType: 'image/jpeg' },
		{ field: 'docs', filename: 'details.pdf', contentType: 'application/pdf' },
		{
			field: 'docs',
			filename: 'letter.docx',
			contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
		}
	];
	for (const { field, filename, contentType } of entries) {
		formData.append(field, new File([filename], filename, { type: contentType }));
	}

	assert.deepEqual(await extractUploadedFiles(formData), {
		ok: true,
		attachments: entries.map(({ filename, contentType }) => ({
			filename,
			content: Buffer.from(filename),
			contentType
		})),
		files: entries.map((entry) => ({ ...entry, size: Buffer.byteLength(entry.filename) }))
	});
});

test('strips directory paths and control characters and resolves generic MIME types', async () => {
	const formData = new FormData();
	formData.append(
		'file',
		new File(['pdf'], '../../evil.pdf', { type: 'application/octet-stream' })
	);
	formData.append(
		'file',
		new File(['txt'], 'C:\\fakepath\\no\u0000tes\r\n.txt', { type: 'text/plain' })
	);

	const result = await extractUploadedFiles(formData);
	assert.equal(result.ok, true);
	if (result.ok) {
		assert.deepEqual(result.files, [
			{ field: 'file', filename: 'evil.pdf', contentType: 'application/pdf', size: 3 },
			{ field: 'file', filename: 'notes.txt', contentType: 'text/plain', size: 3 }
		]);
		assert.equal(result.attachments[0].contentType, 'application/pdf');
	}
});

test('rejects a file over 5 MB', async () => {
	const formData = new FormData();
	formData.append(
		'file',
		new File([new Uint8Array(MAX_FILE_SIZE_BYTES + 1)], 'large.pdf', { type: 'application/pdf' })
	);

	assert.deepEqual(await extractUploadedFiles(formData), {
		ok: false,
		status: 413,
		error: 'Each file must be 5 MB or smaller'
	});
});

test('accepts 10 MB total and rejects larger totals', async () => {
	const formData = new FormData();
	const file = new File([new Uint8Array(MAX_FILE_SIZE_BYTES)], 'large.pdf', {
		type: 'application/pdf'
	});
	formData.append('file', file);
	formData.append('file', file);
	assert.equal((await extractUploadedFiles(formData)).ok, true);

	formData.append('file', new File(['a'], 'small.pdf', { type: 'application/pdf' }));
	assert.deepEqual(await extractUploadedFiles(formData), {
		ok: false,
		status: 413,
		error: 'Total file size must be 10 MB or smaller'
	});
});

test('rejects more than 5 files even when they share a form field', async () => {
	const formData = new FormData();
	const file = new File(['a'], 'small.pdf', { type: 'application/pdf' });
	for (let index = 0; index <= MAX_FILES_PER_SUBMISSION; index += 1) {
		formData.append('file', file);
	}

	assert.deepEqual(await extractUploadedFiles(formData), {
		ok: false,
		status: 400,
		error: 'A submission can contain up to 5 files'
	});
});

test('rejects unsupported and mismatched file types and extensions', async () => {
	for (const [filename, type] of [
		['unsafe.exe', 'application/octet-stream'],
		['unsafe.html', 'text/plain'],
		['unsafe.js', 'application/octet-stream'],
		['unsafe.txt', 'text/html'],
		['mismatch.pdf', 'image/jpeg'],
		['extensionless', 'application/pdf']
	]) {
		const formData = new FormData();
		formData.append('file', new File(['a'], filename, { type }));
		assert.deepEqual(
			await extractUploadedFiles(formData),
			{ ok: false, status: 400, error: 'Unsupported file type or extension' },
			filename
		);
	}
});
