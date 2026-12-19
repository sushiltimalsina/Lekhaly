import { join } from "node:path";
import { UnprocessableEntityException } from "@nestjs/common";
import PDFDocument from "pdfkit";

const bundledFont = join(__dirname, "fonts", "NotoSansDevanagari.ttf");

export async function encodeReportPdf(
  title: string,
  lines: string[],
  orientation: "portrait" | "landscape" = "portrait",
  maxLines = 3_000
) {
  if (lines.length > maxLines) {
    throw new UnprocessableEntityException(`PDF export exceeds ${maxLines.toLocaleString("en-US")} lines. Select a narrower range.`);
  }
  const textBytes = lines.reduce((size, line) => size + Buffer.byteLength(line, "utf8"), 0);
  if (textBytes > 8 * 1024 * 1024) {
    throw new UnprocessableEntityException("PDF export text exceeds 8 MiB. Select a narrower range.");
  }
  return new Promise<{ contentType: string; contentBase64: string }>((resolve, reject) => {
    const document = new PDFDocument({ size: "A4", layout: orientation, margin: 44, font: bundledFont, info: { Title: title } });
    const chunks: Buffer[] = [];
    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.once("error", reject);
    document.once("end", () => {
      resolve({ contentType: "application/pdf", contentBase64: Buffer.concat(chunks).toString("base64") });
    });
    document.fontSize(18).text(title).moveDown();
    document.fontSize(9);
    for (const line of lines) {
      if (line.trim()) document.text(line, { lineGap: 2 });
      else document.moveDown(0.6);
    }
    document.end();
  });
}
