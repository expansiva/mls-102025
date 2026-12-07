/// <mls fileReference="_102025_/l2/collabMessagesAttachmentUpload.ts" enhancement="_blank" />

import type * as msg from '/_102025_/l2/shared/interfaces.js';
import type {
    msgCompleteAttachmentUpload,
    msgCreateAttachmentUpload,
    msgReportAttachmentUploadFailure
} from '/_102025_/l2/shared/api.js';

export const MAX_ATTACHMENTS_PER_MESSAGE = 6;

/** The cm calls and the browser pieces the upload needs; callers pass the real ones, tests pass fakes. */
export interface AttachmentUploadDeps {
    create: typeof msgCreateAttachmentUpload;
    report: typeof msgReportAttachmentUploadFailure;
    complete: typeof msgCompleteAttachmentUpload;
    putFile: (url: string, init: { method: 'PUT'; headers: Record<string, string>; body: File }) => Promise<Response>;
    isOnline: () => boolean;
    pageOrigin: string;
}

export interface AttachmentUploadArgs {
    userId: string;
    threadId: string;
    content: string;
    replyTo?: string;
    files: File[];
}

/**
 * Sends one message with up to 6 attachments: create → PUT to the storage → report on failure → complete.
 * Returns the message the cm created; throws an Error with the cause when any step fails.
 */
export async function uploadAttachmentsAndSend(args: AttachmentUploadArgs, deps: AttachmentUploadDeps): Promise<msg.Message> {
    const { userId, threadId, content, replyTo, files } = args;
    const attachments: msg.AttachmentUploadCompletion[] = [];

    for (const file of files.slice(0, MAX_ATTACHMENTS_PER_MESSAGE)) {
        const contentType = file.type || 'application/octet-stream';
        const createResult = await deps.create({
            userId,
            threadId,
            fileName: file.name,
            contentType,
            sizeBytes: file.size
        });
        if (!createResult.success || !createResult.response) {
            throw new Error(createResult.error || 'Failed to create attachment upload');
        }
        const upload = createResult.response;

        const reportUploadFailure = async (failure: 'network' | 'http', httpStatus?: number) => {
            const reportResult = await deps.report({
                userId,
                threadId,
                attachmentId: upload.attachmentId,
                storageKey: upload.storageKey,
                fileName: file.name,
                contentType,
                sizeBytes: file.size,
                stage: 'storage_put',
                failure,
                ...(httpStatus !== undefined ? { httpStatus } : {}),
                pageOrigin: deps.pageOrigin
            });
            if (!reportResult.success) {
                console.error(`Failed to report attachment upload failure: ${reportResult.error}`);
            }
        };

        let uploadResponse: Response;
        try {
            uploadResponse = await deps.putFile(upload.uploadUrl, {
                method: 'PUT',
                headers: upload.headers,
                body: file
            });
        } catch (err) {
            if (deps.isOnline()) {
                await reportUploadFailure('network');
            }
            throw err;
        }
        if (!uploadResponse.ok) {
            await reportUploadFailure('http', uploadResponse.status);
            throw new Error(`Failed to upload attachment: ${file.name}`);
        }

        attachments.push({
            attachmentId: upload.attachmentId,
            storageKey: upload.storageKey,
            fileName: file.name,
            contentType,
            sizeBytes: file.size
        });
    }

    const result = await deps.complete({
        userId,
        threadId,
        content,
        ...(replyTo ? { replyTo } : {}),
        attachments
    });
    if (!result.success || !result.response?.message) {
        throw new Error(result.error || 'Failed to complete attachment upload');
    }
    return result.response.message;
}
