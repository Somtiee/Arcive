import { sha256Hex } from "./digest";

/**
 * ARCIVE private envelope. Wraps a file before Seal encryption so the original filename, MIME type and a
 * plaintext digest travel inside the ciphertext rather than on chain:
 *
 *   "ARCV" (4) | version u8 (1) | header length u32 LE (4) | header JSON (UTF-8) | file bytes
 *
 * A recipient who decrypts gets the real name back without any public metadata leak, and the digest lets
 * the reader prove the bytes are exactly what the owner uploaded.
 */

const MAGIC = [0x41, 0x52, 0x43, 0x56]; // "ARCV"
const VERSION = 1;
const PREFIX_BYTES = 9;
const MAX_HEADER_BYTES = 16 * 1024;

export type EnvelopeHeader = {
  name: string;
  mimeType: string;
  size: number;
  sha256: string;
  createdAt: number;
};

export class EnvelopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvelopeError";
  }
}

export async function sealEnvelope(
  file: { name: string; mimeType: string; bytes: Uint8Array },
  createdAt = Date.now(),
): Promise<{ envelope: Uint8Array; header: EnvelopeHeader }> {
  const header: EnvelopeHeader = {
    name: file.name,
    mimeType: file.mimeType || "application/octet-stream",
    size: file.bytes.byteLength,
    sha256: await sha256Hex(file.bytes),
    createdAt,
  };
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  if (headerBytes.byteLength > MAX_HEADER_BYTES) {
    throw new EnvelopeError("File name is too long to store.");
  }
  const envelope = new Uint8Array(PREFIX_BYTES + headerBytes.byteLength + file.bytes.byteLength);
  envelope.set(MAGIC, 0);
  envelope[4] = VERSION;
  new DataView(envelope.buffer).setUint32(5, headerBytes.byteLength, true);
  envelope.set(headerBytes, PREFIX_BYTES);
  envelope.set(file.bytes, PREFIX_BYTES + headerBytes.byteLength);
  return { envelope, header };
}

/** Parses and verifies an envelope. Throws EnvelopeError on any structural or digest mismatch. */
export async function openEnvelope(envelope: Uint8Array): Promise<{ header: EnvelopeHeader; bytes: Uint8Array }> {
  if (envelope.byteLength < PREFIX_BYTES || MAGIC.some((byte, i) => envelope[i] !== byte)) {
    throw new EnvelopeError("Decrypted content is not an ARCIVE file.");
  }
  if (envelope[4] !== VERSION) {
    throw new EnvelopeError(`Unsupported ARCIVE file version ${envelope[4]}.`);
  }
  const headerLength = new DataView(envelope.buffer, envelope.byteOffset, envelope.byteLength).getUint32(5, true);
  if (headerLength > MAX_HEADER_BYTES || PREFIX_BYTES + headerLength > envelope.byteLength) {
    throw new EnvelopeError("ARCIVE file header is corrupt.");
  }
  let header: EnvelopeHeader;
  try {
    header = JSON.parse(new TextDecoder().decode(envelope.subarray(PREFIX_BYTES, PREFIX_BYTES + headerLength)));
  } catch {
    throw new EnvelopeError("ARCIVE file header is corrupt.");
  }
  if (typeof header?.name !== "string" || typeof header.sha256 !== "string" || typeof header.size !== "number") {
    throw new EnvelopeError("ARCIVE file header is incomplete.");
  }
  const bytes = envelope.slice(PREFIX_BYTES + headerLength);
  if (bytes.byteLength !== header.size) {
    throw new EnvelopeError("File is incomplete: its size does not match the uploaded size.");
  }
  if ((await sha256Hex(bytes)) !== header.sha256) {
    throw new EnvelopeError("File failed its integrity check: content digest does not match.");
  }
  return { header, bytes };
}
