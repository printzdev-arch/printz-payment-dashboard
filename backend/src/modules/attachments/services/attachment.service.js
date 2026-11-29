const path = require("path");
const crypto = require("crypto");
const attachmentRepository = require("../models/Attachment");
const ErrorHelper = require("../../../utils/errors/ApiError");
const storage = require("../../../utils/storage");

const ALLOWED_EXTENSIONS = new Set([
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "ai",
  "psd",
  "cdr",
  "tif",
  "tiff",
  "zip",
]);

const MAX_FILE_SIZE = 25 * 1024 * 1024; // 25 MB

class AttachmentService {
  constructor(repository = attachmentRepository) {
    this.repository = repository;
  }

  /**
   * Upload and register an attachment file.
   * Handles deduplication via SHA256 checksum per entity.
   */
  async uploadAttachment({
    fileBuffer,
    fileName,
    mimeType,
    size,
    entityType,
    entityId,
    uploadedBy,
  }) {
    if (!fileBuffer || !fileName || !entityType || !entityId) {
      throw ErrorHelper.badRequest("fileBuffer, fileName, entityType, and entityId are required");
    }

    if (size > MAX_FILE_SIZE) {
      throw ErrorHelper.badRequest(`File size exceeds 25 MB limit (${(size / 1024 / 1024).toFixed(2)} MB)`);
    }

    const ext = path.extname(fileName).replace(".", "").toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      throw ErrorHelper.badRequest(
        `File extension '.${ext}' is not allowed. Supported types: ${Array.from(ALLOWED_EXTENSIONS).join(", ")}`
      );
    }

    // Compute SHA256 checksum
    const checksum = crypto.createHash("sha256").update(fileBuffer).digest("hex");

    // Check for duplicate on same entity
    const existing = await this.repository.findByChecksumAndEntity(checksum, entityType, entityId);
    if (existing) {
      return {
        ...existing,
        isDuplicate: true,
        message: "Identical file already attached to this entity",
      };
    }

    // Storage key: <entityType>/<entityId>/<uuid>-<fileName>. entityType and entityId come from the request, so
    // they are cleaned: they must never add "../" parts to where the file is written.
    const uuid = crypto.randomUUID();
    const sanitizedFileName = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, "_");
    const storageKey = `${storage.cleanSegment(entityType)}/${storage.cleanSegment(entityId)}/${uuid}-${sanitizedFileName}`;

    // Write the file to the active storage (local disk or the NAS)
    const saved = await storage.save(storageKey, fileBuffer, { mimeType });

    const attachment = await this.repository.create({
      entityType: String(entityType).trim(),
      entityId,
      fileName: sanitizedFileName,
      mimeType: mimeType || "application/octet-stream",
      size,
      checksum,
      storageProvider: saved.provider,
      storageKey: saved.storageKey,
      uploadedBy,
      uploadedAt: new Date(),
    });

    return attachment;
  }

  async getAttachments(filters = {}, pagination = {}) {
    return this.repository.findAll(filters, pagination);
  }

  async getAttachmentById(id) {
    const attachment = await this.repository.findById(id);
    if (!attachment) {
      throw ErrorHelper.notFound("Attachment not found");
    }
    return attachment;
  }

  /** The attachment and its file as { stream, size }, read from the storage that holds it. */
  async openAttachment(id) {
    const attachment = await this.getAttachmentById(id);
    const file = await storage.open(attachment.storageKey, attachment.storageProvider);
    if (!file) {
      throw ErrorHelper.notFound("Attached file not found on storage");
    }
    return { attachment, file };
  }

  async deleteAttachment(id, userId = null) {
    const attachment = await this.getAttachmentById(id);

    // Delete the file from the storage that holds it
    try {
      await storage.remove(attachment.storageKey, attachment.storageProvider);
    } catch (err) {
      console.warn("[AttachmentService] Could not delete file:", err.message);
    }

    const deleted = await this.repository.deleteById(id);

    return deleted;
  }
}

module.exports = new AttachmentService();
