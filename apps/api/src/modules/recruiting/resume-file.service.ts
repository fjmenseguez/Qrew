import { createHash } from 'node:crypto';
import type { Readable } from 'node:stream';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AppException, notFound } from '../../common/app.exception.js';
import { newId } from '../../common/ids.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { tenantObjectKey } from '../storage/object-storage.js';
import { StorageService } from '../storage/storage.service.js';
import { detectResumeFile, sanitizeResumeFileName } from './resume-file.js';

export interface UploadedResumeFile {
  originalName: string;
  buffer: Buffer;
}

/**
 * Stores original candidate resumes in the organization's configured storage.
 * Metadata lives in PostgreSQL; bytes live in the provider. Every read and write
 * is scoped to the caller's organization through the candidate relation.
 */
@Injectable()
export class ResumeFileService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(StorageService) private readonly storage: StorageService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async upload(
    organizationId: string,
    actorUserId: string,
    candidateId: string,
    file: UploadedResumeFile,
    options: { isPrimary: boolean },
  ) {
    // Validate before touching the provider, so rejected files never leave a trace.
    const detected = detectResumeFile(file.buffer, file.originalName);
    await this.requireCandidate(organizationId, candidateId);
    const { provider, adapter } = await this.storage.resolveActive(organizationId);

    const resumeId = newId();
    const fileName = sanitizeResumeFileName(file.originalName, detected.extension);
    const key = tenantObjectKey(organizationId, 'candidates', candidateId, 'resumes', resumeId, fileName);
    let reference: string;
    try {
      reference = await adapter.put(key, file.buffer, detected.mimeType);
    } catch {
      throw new AppException(
        'STORAGE_UNAVAILABLE',
        'The file could not be saved to storage. Check the storage configuration and try again.',
        HttpStatus.BAD_GATEWAY,
      );
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        const existing = await tx.candidateResume.count({ where: { candidateId } });
        const isPrimary = options.isPrimary || existing === 0;
        if (isPrimary) {
          await tx.candidateResume.updateMany({ where: { candidateId }, data: { isPrimary: false } });
        }
        await tx.candidateResume.create({
          data: {
            id: resumeId,
            candidateId,
            fileName,
            mimeType: detected.mimeType,
            textContent: null,
            isPrimary,
            storageProvider: provider,
            storageKey: reference,
            sizeBytes: file.buffer.length,
            sha256: createHash('sha256').update(file.buffer).digest('hex'),
          },
        });
        await tx.candidate.update({ where: { id: candidateId }, data: { updatedBy: actorUserId } });
      });
    } catch (error) {
      // Best-effort cleanup so a failed database write does not orphan the object.
      await adapter.remove(reference).catch(() => undefined);
      throw error;
    }

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CandidateResumeUploaded',
      resourceType: 'candidate_resume',
      resourceId: resumeId,
      metadata: { provider, sizeBytes: file.buffer.length, mimeType: detected.mimeType },
    });
    return { id: resumeId };
  }

  async download(organizationId: string, actorUserId: string, candidateId: string, resumeId: string) {
    const resume = await this.prisma.candidateResume.findFirst({
      where: { id: resumeId, candidateId, candidate: { organizationId, deletedAt: null } },
    });
    if (!resume || !resume.storageKey || !resume.storageProvider) {
      throw notFound('Resume file not found.');
    }

    const adapter = await this.storage.resolveForProvider(organizationId, resume.storageProvider);
    let stream: Readable;
    try {
      stream = await adapter.open(resume.storageKey);
    } catch {
      throw new AppException(
        'STORAGE_UNAVAILABLE',
        'The file could not be read from storage. Try again later.',
        HttpStatus.BAD_GATEWAY,
      );
    }

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CandidateResumeDownloaded',
      resourceType: 'candidate_resume',
      resourceId: resume.id,
    });
    return { stream, fileName: resume.fileName, mimeType: resume.mimeType, sizeBytes: resume.sizeBytes };
  }

  async remove(organizationId: string, actorUserId: string, candidateId: string, resumeId: string) {
    const resume = await this.prisma.candidateResume.findFirst({
      where: {
        id: resumeId,
        candidateId,
        candidate: { organizationId, deletedAt: null },
      },
      select: { id: true, storageProvider: true, storageKey: true },
    });
    if (!resume) {
      throw notFound('Resume not found.');
    }

    if (resume.storageProvider && resume.storageKey) {
      try {
        const adapter = await this.storage.resolveForProvider(organizationId, resume.storageProvider);
        await adapter.remove(resume.storageKey);
      } catch {
        // Proceed with deleting the metadata record even if remote object is already absent.
      }
    }

    await this.prisma.candidateResume.delete({ where: { id: resume.id } });
    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CandidateResumeDeleted',
      resourceType: 'candidate_resume',
      resourceId: resume.id,
    });
  }

  private async requireCandidate(organizationId: string, candidateId: string) {
    const candidate = await this.prisma.candidate.findFirst({
      where: { id: candidateId, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!candidate) {
      throw notFound('Candidate not found.');
    }
  }
}
