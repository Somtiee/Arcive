import { describe, expect, it } from "vitest";

import { describeListingFile } from "@/lib/arc/listing-file";

describe("describeListingFile", () => {
  it("names common file kinds with a readable size", () => {
    expect(describeListingFile({ contentType: "image/png", size: 384717 })).toBe("PNG image · 376 KB");
    expect(describeListingFile({ contentType: "application/pdf", size: 3 * 1024 * 1024 })).toBe("PDF document · 3.0 MB");
    expect(describeListingFile({ contentType: "application/octet-stream", size: 10 })).toBe("File · 1 KB");
    expect(describeListingFile({ contentType: "image/svg+xml", size: 2048 })).toBe("SVG image · 2 KB");
  });
});
