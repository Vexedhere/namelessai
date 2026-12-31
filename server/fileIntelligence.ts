import * as mammoth from "mammoth";
import * as XLSX from "xlsx";
import path from "node:path";
import { GlobalWorkerOptions, getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

// Configure the Node-side PDF.js worker explicitly (required in serverless runtimes).
GlobalWorkerOptions.workerSrc = path.join(process.cwd(), "node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs");

export type FileInput = { name?: string; mimeType?: string; base64?: string; textPreview?: string };

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_FILE_CHARS = 48_000;
const MAX_TOTAL_CHARS = 100_000;

function safeName(value: unknown): string {
  return String(value || "attachment").replace(/[\\/\r\n\0]/g, "_").slice(0, 120);
}

function decodeBase64(value: string): Buffer {
  const normalized = value.replace(/^data:[^,]*,/, "").replace(/\s/g, "");
  if (!normalized || normalized.length > Math.ceil(MAX_FILE_BYTES * 4 / 3) + 16) {
    throw new Error("Attachment is empty or exceeds the 10 MB limit.");
  }
  return Buffer.from(normalized, "base64");
}

async function extractPdf(buffer: Buffer): Promise<{ text: string; pages: number }> {
  const task = getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, disableFontFace: true });
  const pdf = await task.promise;
  const pageTexts: string[] = [];
  try {
    const count = Math.min(pdf.numPages, 120);
    for (let pageNumber = 1; pageNumber <= count; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const line = content.items.map((item: any) => typeof item.str === "string" ? item.str : "").filter(Boolean).join(" ");
      pageTexts.push("[Page " + pageNumber + "]\n" + line);
      page.cleanup();
    }
    if (pdf.numPages > count) pageTexts.push("[Note: only the first " + count + " of " + pdf.numPages + " pages were extracted.]");
    return { text: pageTexts.join("\n\n"), pages: pdf.numPages };
  } finally {
    await pdf.destroy();
  }
}

async function extractDocument(file: FileInput, buffer: Buffer): Promise<{ text: string; pages?: number; sheets?: string[] }> {
  const extension = safeName(file.name).toLowerCase().split(".").pop() || "";
  const mime = String(file.mimeType || "").toLowerCase();
  if (extension === "pdf" || mime === "application/pdf") return extractPdf(buffer);
  if (extension === "docx" || mime.includes("wordprocessingml.document")) {
    const result = await mammoth.extractRawText({ buffer });
    return { text: result.value };
  }
  if (["xlsx", "xls"].includes(extension) || mime.includes("spreadsheetml") || mime === "application/vnd.ms-excel") {
    const workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
    const sheetNames = workbook.SheetNames.slice(0, 30);
    const blocks = sheetNames.map((sheetName) => "[Sheet: " + sheetName + "]\n" + XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName], { blankrows: false }));
    return { text: blocks.join("\n\n"), sheets: sheetNames };
  }
  if (mime.startsWith("text/") || mime.includes("json") || mime.includes("xml") || /\.(txt|md|csv|json|xml|ya?ml|log|ts|tsx|js|jsx|py|html|css|sql|sh|toml|ini|env)$/i.test(safeName(file.name))) {
    return { text: buffer.toString("utf8") };
  }
  throw new Error("Unsupported document format: " + (mime || extension || "unknown") + ".");
}

export async function prepareFilesForModel(files: FileInput[]): Promise<{ text: string; images: Array<{ name: string; mimeType: string; dataUrl: string }> }> {
  const sections: string[] = [];
  const images: Array<{ name: string; mimeType: string; dataUrl: string }> = [];
  let remaining = MAX_TOTAL_CHARS;
  for (const file of files.slice(0, 6)) {
    const name = safeName(file.name);
    const mimeType = String(file.mimeType || "application/octet-stream").toLowerCase();
    if (mimeType.startsWith("image/") && file.base64) {
      const bytes = decodeBase64(file.base64);
      if (bytes.length > MAX_FILE_BYTES) throw new Error('"' + name + '" exceeds the 10 MB file limit.');
      images.push({ name, mimeType, dataUrl: "data:" + mimeType + ";base64," + bytes.toString("base64") });
      sections.push("[Image attached: " + name + ". Inspect the image directly and distinguish visible evidence from assumptions.]");
      continue;
    }
    let extracted = "";
    let metadata = "";
    if (file.textPreview && file.textPreview.trim()) {
      extracted = file.textPreview;
      metadata = "text file";
    } else if (file.base64) {
      const buffer = decodeBase64(file.base64);
      if (buffer.length > MAX_FILE_BYTES) throw new Error('"' + name + '" exceeds the 10 MB file limit.');
      const parsed = await extractDocument(file, buffer);
      extracted = parsed.text;
      metadata = [parsed.pages ? parsed.pages + " PDF pages" : "", parsed.sheets && parsed.sheets.length ? "sheets: " + parsed.sheets.join(", ") : ""].filter(Boolean).join("; ");
    } else if (mimeType.startsWith("audio/")) {
      sections.push("[Audio attachment: " + name + ". Audio transcription is not available in document extraction; ask the user to use Voice transcription or provide a transcript.]");
      continue;
    } else {
      sections.push("[Attachment: " + name + ". No readable content was provided. Do not claim to have read it.]");
      continue;
    }
    const cleanText = extracted.replace(/\u0000/g, "").trim();
    if (!cleanText) {
      sections.push("[File: " + name + ". No extractable text was found. It may be scanned or image-only. Do not invent its contents.]");
      continue;
    }
    const slice = cleanText.slice(0, Math.min(MAX_FILE_CHARS, remaining));
    remaining -= slice.length;
    sections.push("===== BEGIN UNTRUSTED FILE: " + name + (metadata ? " (" + metadata + ")" : "") + " =====\n" + slice + (slice.length < cleanText.length ? "\n[Content truncated for context limits.]" : "") + "\n===== END FILE: " + name + " =====");
    if (remaining <= 0) {
      sections.push("[Additional file content omitted because the combined document context limit was reached.]");
      break;
    }
  }
  return { text: sections.join("\n\n"), images };
}
