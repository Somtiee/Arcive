import { describe, expect, it } from "vitest";

import { digestMatches, fromHex, sha256Hex, toHex } from "@/lib/storage/digest";
import { EnvelopeError, openEnvelope, sealEnvelope } from "@/lib/storage/envelope";

const file = { name: "board-minutes.pdf", mimeType: "application/pdf", bytes: new TextEncoder().encode("confidential minutes") };

describe("digest", () => {
  it("computes the standard SHA-256", async () => {
    expect(await sha256Hex(new TextEncoder().encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("round-trips hex", () => {
    const bytes = new Uint8Array([0, 1, 254, 255]);
    expect(fromHex(toHex(bytes))).toEqual(bytes);
  });
  it("matches digests case-insensitively and rejects others", async () => {
    const digest = await sha256Hex(file.bytes);
    expect(await digestMatches(file.bytes, digest.toUpperCase())).toBe(true);
    expect(await digestMatches(new TextEncoder().encode("tampered"), digest)).toBe(false);
  });
});

describe("envelope", () => {
  it("round-trips name, type and content", async () => {
    const { envelope, header } = await sealEnvelope(file, 1_700_000_000_000);
    const opened = await openEnvelope(envelope);
    expect(opened.header).toEqual(header);
    expect(opened.header.name).toBe("board-minutes.pdf");
    expect(new TextDecoder().decode(opened.bytes)).toBe("confidential minutes");
  });

  it("rejects tampered content", async () => {
    const { envelope } = await sealEnvelope(file);
    envelope[envelope.length - 1] ^= 0xff;
    await expect(openEnvelope(envelope)).rejects.toThrow(EnvelopeError);
  });

  it("rejects truncated content", async () => {
    const { envelope } = await sealEnvelope(file);
    await expect(openEnvelope(envelope.slice(0, envelope.length - 3))).rejects.toThrow(/incomplete/);
  });

  it("rejects bytes that are not an ARCIVE envelope", async () => {
    await expect(openEnvelope(new TextEncoder().encode("plain text, not an envelope"))).rejects.toThrow(/not an ARCIVE file/);
  });

  it("rejects a corrupt header length", async () => {
    const { envelope } = await sealEnvelope(file);
    new DataView(envelope.buffer).setUint32(5, 0xffffff, true);
    await expect(openEnvelope(envelope)).rejects.toThrow(/corrupt/);
  });
});
