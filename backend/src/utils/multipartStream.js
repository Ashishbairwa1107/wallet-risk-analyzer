const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { AppError } = require('../middleware/errorMiddleware');
const {
  ensureEvidenceStorageDirs,
  sanitizeOriginalFilename,
  safeUnlink,
} = require('./evidenceCrypto');

const HEADER_BYTES_CAPTURE = 512;
const MAX_FIELD_BYTES = 16 * 1024;
const MAX_FIELDS = 30;
const MAX_HEADER_BUFFER_BYTES = 16 * 1024;

function parseBoundary(contentType) {
  if (!contentType || typeof contentType !== 'string') return null;
  if (!contentType.toLowerCase().includes('multipart/form-data')) return null;
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  if (!match) return null;
  const raw = (match[1] || match[2] || '').trim();
  if (!raw || raw.length > 200) return null;
  return raw;
}

function parsePartHeaders(headerText) {
  const lines = headerText.split(/\r\n/);
  const headers = {};
  for (const line of lines) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    headers[key] = val;
  }

  const disp = headers['content-disposition'] || '';
  const nameMatch = /name="([^"]+)"/i.exec(disp);
  const filenameMatch = /filename="([^"]*)"/i.exec(disp);
  const filenameStarMatch = /filename\*=UTF-8''([^;\r\n]+)/i.exec(disp);

  let rawFilename = null;
  if (filenameStarMatch && filenameStarMatch[1]) {
    try {
      rawFilename = decodeURIComponent(filenameStarMatch[1]);
    } catch {
      rawFilename = filenameStarMatch[1];
    }
  } else if (filenameMatch && filenameMatch[1] !== undefined) {
    rawFilename = filenameMatch[1];
  }

  return {
    fieldName: nameMatch ? nameMatch[1] : null,
    fileName: rawFilename !== null ? sanitizeOriginalFilename(rawFilename) : null,
    hasFileDisposition: rawFilename !== null,
    contentType: headers['content-type'] || 'application/octet-stream',
  };
}

/**
 * Zero-dependency streaming multipart/form-data parser.
 * Streams uploaded file bytes directly to a temporary file inside controlled storage
 * while simultaneously computing SHA-256 and capturing the first 512 header bytes.
 * Memory usage stays O(1) even for large files.
 */
function parseMultipartUpload(req, { maxFileBytes }) {
  return new Promise((resolve, reject) => {
    const boundaryStr = parseBoundary(req.headers['content-type']);
    if (!boundaryStr) {
      return reject(
        new AppError('Expected multipart/form-data request with a valid boundary.', 400)
      );
    }

    const { tempDir } = ensureEvidenceStorageDirs();
    const openingBoundary = Buffer.from(`--${boundaryStr}`);
    const delimiter = Buffer.from(`\r\n--${boundaryStr}`);
    const headerSep = Buffer.from('\r\n\r\n');

    const fields = {};
    let fieldCount = 0;
    let fileInfo = null;
    let fileWriteStream = null;
    let fileHash = null;
    let fileBytes = 0;
    let headerBytesList = [];
    let headerBytesLen = 0;
    let tempFilePath = null;

    let currentPart = null;
    let fieldChunks = [];
    let fieldBytes = 0;

    // State machine: 'preamble' | 'headers' | 'body' | 'after_boundary' | 'done'
    let state = 'preamble';
    let buffer = Buffer.alloc(0);
    let aborted = false;

    const cleanupAndReject = (err) => {
      if (aborted) return;
      aborted = true;
      if (fileWriteStream) {
        fileWriteStream.destroy();
        fileWriteStream = null;
      }
      safeUnlink(tempFilePath);
      try {
        req.unpipe();
        req.resume();
      } catch {
        // ignore
      }
      reject(err);
    };

    const finishFileWriteStream = () =>
      new Promise((resClose, rejClose) => {
        if (!fileWriteStream) return resClose();
        const ws = fileWriteStream;
        fileWriteStream = null;
        ws.on('finish', resClose);
        ws.on('error', rejClose);
        ws.end();
      });

    const handleBodyData = (chunk) => {
      if (!chunk || chunk.length === 0 || !currentPart) return;
      if (currentPart.hasFileDisposition) {
        fileBytes += chunk.length;
        if (fileBytes > maxFileBytes) {
          cleanupAndReject(
            new AppError(
              `Uploaded file exceeds the maximum allowed size of ${Math.round(maxFileBytes / (1024 * 1024))} MB.`,
              413
            )
          );
          return;
        }
        if (headerBytesLen < HEADER_BYTES_CAPTURE) {
          const needed = HEADER_BYTES_CAPTURE - headerBytesLen;
          const slice = chunk.subarray(0, needed);
          headerBytesList.push(Buffer.from(slice));
          headerBytesLen += slice.length;
        }
        fileHash.update(chunk);
        const canContinue = fileWriteStream.write(chunk);
        if (!canContinue) {
          req.pause();
          fileWriteStream.once('drain', () => {
            if (!aborted) req.resume();
          });
        }
      } else {
        fieldBytes += chunk.length;
        if (fieldBytes > MAX_FIELD_BYTES) {
          cleanupAndReject(new AppError('Form field value exceeds maximum allowed size.', 400));
          return;
        }
        fieldChunks.push(chunk);
      }
    };

    const finalizeCurrentPart = () => {
      if (!currentPart) return;
      if (currentPart.hasFileDisposition) {
        fileInfo = {
          fieldName: currentPart.fieldName,
          originalName: currentPart.fileName || 'evidence-file',
          claimedMimeType: currentPart.contentType,
          tempPath: tempFilePath,
          size: fileBytes,
          sha256Hash: fileHash ? fileHash.digest('hex').toLowerCase() : null,
          headerBuffer: Buffer.concat(headerBytesList, headerBytesLen),
        };
      } else if (currentPart.fieldName) {
        fieldCount += 1;
        if (fieldCount > MAX_FIELDS) {
          cleanupAndReject(new AppError('Too many form fields in request.', 400));
          return;
        }
        fields[currentPart.fieldName] = Buffer.concat(fieldChunks).toString('utf8');
      }
      currentPart = null;
      fieldChunks = [];
      fieldBytes = 0;
    };

    const processBuffer = () => {
      while (!aborted && state !== 'done') {
        if (state === 'preamble') {
          const idx = buffer.indexOf(openingBoundary);
          if (idx === -1) {
            if (buffer.length > openingBoundary.length) {
              buffer = buffer.subarray(buffer.length - openingBoundary.length);
            }
            return;
          }
          buffer = buffer.subarray(idx + openingBoundary.length);
          state = 'after_boundary';
        } else if (state === 'after_boundary') {
          if (buffer.length < 2) return;
          if (buffer[0] === 0x2d && buffer[1] === 0x2d) {
            // Closing "--"
            state = 'done';
            buffer = Buffer.alloc(0);
            return;
          }
          if (buffer[0] === 0x0d && buffer[1] === 0x0a) {
            buffer = buffer.subarray(2);
            state = 'headers';
          } else {
            cleanupAndReject(new AppError('Malformed multipart boundary framing.', 400));
            return;
          }
        } else if (state === 'headers') {
          const idx = buffer.indexOf(headerSep);
          if (idx === -1) {
            if (buffer.length > MAX_HEADER_BUFFER_BYTES) {
              cleanupAndReject(new AppError('Multipart part header exceeds allowed limit.', 400));
            }
            return;
          }
          const headerText = buffer.subarray(0, idx).toString('utf8');
          buffer = buffer.subarray(idx + headerSep.length);
          currentPart = parsePartHeaders(headerText);

          if (currentPart.hasFileDisposition) {
            if (fileInfo || fileWriteStream) {
              cleanupAndReject(
                new AppError('Only one file upload is permitted per request.', 400)
              );
              return;
            }
            tempFilePath = path.join(tempDir, `upload-${crypto.randomUUID()}.part`);
            fileWriteStream = fs.createWriteStream(tempFilePath, { flags: 'wx' });
            fileWriteStream.on('error', (err) => {
              cleanupAndReject(new AppError(`Failed to write uploaded file: ${err.message}`, 500));
            });
            fileHash = crypto.createHash('sha256');
            fileBytes = 0;
            headerBytesList = [];
            headerBytesLen = 0;
          } else {
            fieldChunks = [];
            fieldBytes = 0;
          }
          state = 'body';
        } else if (state === 'body') {
          const idx = buffer.indexOf(delimiter);
          if (idx === -1) {
            // Keep delimiter.length bytes in buffer so split boundaries across chunks are detected
            if (buffer.length > delimiter.length) {
              const safeLen = buffer.length - delimiter.length;
              const safeChunk = buffer.subarray(0, safeLen);
              buffer = buffer.subarray(safeLen);
              handleBodyData(safeChunk);
            }
            return;
          }
          const bodySlice = buffer.subarray(0, idx);
          handleBodyData(bodySlice);
          if (aborted) return;
          finalizeCurrentPart();
          if (aborted) return;
          buffer = buffer.subarray(idx + delimiter.length);
          state = 'after_boundary';
        }
      }
    };

    req.on('data', (chunk) => {
      if (aborted || state === 'done') return;
      buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk]);
      processBuffer();
    });

    req.on('end', async () => {
      if (aborted) return;
      if (state !== 'done') {
        return cleanupAndReject(new AppError('Incomplete or malformed multipart upload.', 400));
      }
      try {
        await finishFileWriteStream();
        return resolve({ fields, file: fileInfo });
      } catch (err) {
        return cleanupAndReject(new AppError(`Storage error finalizing upload: ${err.message}`, 500));
      }
    });

    req.on('aborted', () => {
      cleanupAndReject(new AppError('File upload was aborted before completion.', 400));
    });

    req.on('error', (err) => {
      cleanupAndReject(new AppError(`Upload stream error: ${err.message}`, 400));
    });
  });
}

module.exports = {
  parseMultipartUpload,
  parseBoundary,
};
