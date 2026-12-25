import { readFileSync } from "node:fs";
import original from "@pdf-lib/fontkit";
import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import direct from "../../apps/worker/src/services/fontkit";

const make = async (kit: typeof original, file: string, text: string) => { const doc = await PDFDocument.create({ updateMetadata: false }); doc.registerFontkit(kit); const font = await doc.embedFont(readFileSync(file), { subset: true, customName: "TEST" }); doc.addPage().drawText(text, { font }); return Buffer.from(await doc.save()).toString("base64"); };
it("embeds exactly the same font bytes as the library's own writer", async () => {
  for (const f of ["Regular", "SemiBold"]) for (const text of ["فاتورة ضريبية ٢٥", "Invoice INV-2026 AED 70.00"]) {
    const file = `assets/fonts/IBMPlexSansArabic-${f}.ttf`; expect(await make(direct, file, text)).toBe(await make(original, file, text));
  }
});
