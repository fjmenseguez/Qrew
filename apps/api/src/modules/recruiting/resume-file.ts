import { basename, extname } from 'node:path';
import { validationError } from '../../common/app.exception.js';

export const MAX_RESUME_BYTES = 10 * 1024 * 1024;

export const RESUME_MIME_TYPES = {
  PDF: 'application/pdf',
  DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
} as const;

export interface DetectedResumeFile {
  mimeType: string;
  extension: '.pdf' | '.docx';
}

/**
 * Accepts PDF and DOCX only. The type comes from the file's leading bytes and the
 * extension, never from the client-declared MIME type. Deep structural checks
 * (zip contents, PDF objects, macros) are a later hardening step.
 */
export function detectResumeFile(buffer: Buffer, originalName: string): DetectedResumeFile {
  if (buffer.length === 0) {
    throw validationError('The uploaded file is empty.');
  }
  if (buffer.length > MAX_RESUME_BYTES) {
    throw validationError('Resume files must be 10 MB or smaller.');
  }
  const extension = extname(originalName).toLowerCase();
  if (extension === '.pdf' && buffer.subarray(0, 5).toString('latin1') === '%PDF-') {
    return { mimeType: RESUME_MIME_TYPES.PDF, extension };
  }
  // DOCX is a ZIP container: local file header signature PK\x03\x04.
  if (extension === '.docx' && buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
    return { mimeType: RESUME_MIME_TYPES.DOCX, extension };
  }
  throw validationError('Upload a PDF or DOCX resume whose contents match its extension.');
}

/** Keeps a readable, path-free file name that is safe inside object keys and headers. */
export function sanitizeResumeFileName(originalName: string, extension: string) {
  const base = basename(originalName).normalize('NFKD').replace(/[^A-Za-z0-9._ -]+/g, '_').replace(/\s+/g, ' ').trim();
  const stem = base.slice(0, base.length - extname(base).length).replace(/^[._ -]+/, '').slice(0, 100);
  return `${stem || 'resume'}${extension}`;
}

/** `attachment` header with an ASCII fallback and an RFC 5987 UTF-8 name. */
export function contentDisposition(fileName: string) {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
