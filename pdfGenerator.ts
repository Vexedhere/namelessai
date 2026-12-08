import PDFDocument from 'pdfkit';
import type { PdfDocumentSpec } from '../src/types.ts';

const PAGE_WIDTH = 595.28; // A4 width in pt
const PAGE_HEIGHT = 841.89; // A4 height in pt
const MARGIN_TOP = 66;
const MARGIN_BOTTOM = 62;
const MARGIN_LEFT = 54;
const MARGIN_RIGHT = 54;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_LEFT - MARGIN_RIGHT;
const USABLE_BOTTOM = PAGE_HEIGHT - MARGIN_BOTTOM;

// Sanitize characters outside WinAnsi range so Helvetica/Courier standard PDF fonts render crisply
function cleanPdfText(input: string): string {
  return String(input || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, ' -- ')
    .replace(/\u2013/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');
}

export async function renderA4Pdf(
  spec: PdfDocumentSpec
): Promise<{ buffer: Buffer; pageCount: number }> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margins: {
          top: MARGIN_TOP,
          bottom: MARGIN_BOTTOM,
          left: MARGIN_LEFT,
          right: MARGIN_RIGHT,
        },
        bufferPages: true,
        info: {
          Title: cleanPdfText(spec.title || 'Untitled Document'),
          Author: cleanPdfText(spec.author || 'NamelessAI Workspace'),
          Subject: cleanPdfText(spec.subject || spec.subtitle || 'Generated Report'),
          Creator: 'NamelessAI V5.3 PDF Studio',
          Producer: 'Nameless Labs PDFKit Engine',
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('error', reject);

      const ensureSpace = (neededHeight: number) => {
        if (doc.y + neededHeight > USABLE_BOTTOM) {
          doc.addPage();
          doc.y = MARGIN_TOP;
        }
      };

      // --- Page 1 Header Band ---
      const headerTop = MARGIN_TOP - 16;
      doc
        .save()
        .rect(MARGIN_LEFT, headerTop, CONTENT_WIDTH, 4)
        .fill('#6D28D9')
        .restore();

      doc.y = headerTop + 18;

      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor('#6B7280')
        .text(
          cleanPdfText(
            `${(spec.author || 'NamelessAI Workspace').toUpperCase()}   |   ${spec.date || new Date().toISOString().slice(0, 10)}`
          ),
          MARGIN_LEFT,
          doc.y,
          { width: CONTENT_WIDTH }
        );

      doc.moveDown(0.5);

      doc
        .font('Helvetica-Bold')
        .fontSize(22)
        .fillColor('#111827')
        .text(cleanPdfText(spec.title || 'Untitled Document'), MARGIN_LEFT, doc.y, {
          width: CONTENT_WIDTH,
          lineGap: 3,
        });

      if (spec.subtitle) {
        doc.moveDown(0.35);
        doc
          .font('Helvetica')
          .fontSize(11.5)
          .fillColor('#4B5563')
          .text(cleanPdfText(spec.subtitle), MARGIN_LEFT, doc.y, {
            width: CONTENT_WIDTH,
            lineGap: 3,
          });
      }

      doc.moveDown(0.8);
      doc
        .save()
        .moveTo(MARGIN_LEFT, doc.y)
        .lineTo(MARGIN_LEFT + CONTENT_WIDTH, doc.y)
        .lineWidth(0.75)
        .strokeColor('#E5E7EB')
        .stroke()
        .restore();

      doc.moveDown(0.9);

      // --- Executive Summary Callout ---
      if (spec.summary && spec.summary.trim()) {
        const summaryText = cleanPdfText(spec.summary.trim());
        doc.font('Helvetica').fontSize(10);
        const textHeight = doc.heightOfString(summaryText, {
          width: CONTENT_WIDTH - 28,
          lineGap: 3.5,
        });
        const boxHeight = textHeight + 34;
        ensureSpace(boxHeight + 12);

        const boxY = doc.y;
        doc
          .save()
          .roundedRect(MARGIN_LEFT, boxY, CONTENT_WIDTH, boxHeight, 6)
          .fill('#F5F3FF')
          .restore();

        doc
          .save()
          .roundedRect(MARGIN_LEFT, boxY, CONTENT_WIDTH, boxHeight, 6)
          .lineWidth(0.75)
          .strokeColor('#DDD6FE')
          .stroke()
          .restore();

        doc
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .fillColor('#5B21B6')
          .text('EXECUTIVE SUMMARY', MARGIN_LEFT + 14, boxY + 11, {
            width: CONTENT_WIDTH - 28,
          });

        doc
          .font('Helvetica')
          .fontSize(10)
          .fillColor('#1F2937')
          .text(summaryText, MARGIN_LEFT + 14, boxY + 25, {
            width: CONTENT_WIDTH - 28,
            lineGap: 3.5,
          });

        doc.y = boxY + boxHeight + 16;
      }

      // --- Sections ---
      const sections = Array.isArray(spec.sections) ? spec.sections : [];

      for (let sIdx = 0; sIdx < sections.length; sIdx++) {
        const section = sections[sIdx];
        const headingText = cleanPdfText(section.heading || `Section ${sIdx + 1}`);
        const headingSize = section.level === 3 ? 11.5 : section.level === 2 ? 13 : 15;

        // Avoid orphaned headings
        ensureSpace(58);

        if (sIdx > 0) {
          doc.moveDown(0.5);
        }

        doc
          .font('Helvetica-Bold')
          .fontSize(headingSize)
          .fillColor('#111827')
          .text(headingText, MARGIN_LEFT, doc.y, {
            width: CONTENT_WIDTH,
            lineGap: 2,
          });

        if (section.level === 1) {
          const lineY = doc.y + 3;
          doc
            .save()
            .moveTo(MARGIN_LEFT, lineY)
            .lineTo(MARGIN_LEFT + CONTENT_WIDTH, lineY)
            .lineWidth(0.5)
            .strokeColor('#E5E7EB')
            .stroke()
            .restore();
          doc.y = lineY + 8;
        } else {
          doc.moveDown(0.35);
        }

        // Paragraphs
        for (const para of section.paragraphs || []) {
          const pText = cleanPdfText(para);
          if (!pText.trim()) continue;
          doc.font('Helvetica').fontSize(10.2);
          const pHeight = doc.heightOfString(pText, {
            width: CONTENT_WIDTH,
            lineGap: 4,
          });
          // Only jump page early if paragraph is short enough to fit on a fresh page
          if (pHeight < USABLE_BOTTOM - MARGIN_TOP && doc.y + pHeight > USABLE_BOTTOM) {
            doc.addPage();
            doc.y = MARGIN_TOP;
          }
          doc
            .font('Helvetica')
            .fontSize(10.2)
            .fillColor('#1F2937')
            .text(pText, MARGIN_LEFT, doc.y, {
              width: CONTENT_WIDTH,
              lineGap: 4,
              align: 'left',
            });
          doc.moveDown(0.55);
        }

        // Bullet points
        if (section.bullets && section.bullets.length > 0) {
          for (const bullet of section.bullets) {
            const bText = cleanPdfText(bullet);
            if (!bText.trim()) continue;
            doc.font('Helvetica').fontSize(10);
            const bHeight = doc.heightOfString(bText, {
              width: CONTENT_WIDTH - 18,
              lineGap: 3.5,
            });
            ensureSpace(Math.min(bHeight + 6, 80));
            const bulletY = doc.y;
            doc
              .font('Helvetica-Bold')
              .fontSize(10)
              .fillColor('#6D28D9')
              .text('-', MARGIN_LEFT + 4, bulletY, { width: 12 });
            doc
              .font('Helvetica')
              .fontSize(10)
              .fillColor('#1F2937')
              .text(bText, MARGIN_LEFT + 18, bulletY, {
                width: CONTENT_WIDTH - 18,
                lineGap: 3.5,
              });
            doc.moveDown(0.3);
          }
          doc.moveDown(0.35);
        }

        // Callout
        if (section.callout && section.callout.trim()) {
          const cText = cleanPdfText(section.callout.trim());
          doc.font('Helvetica-Oblique').fontSize(9.8);
          const cHeight = doc.heightOfString(cText, {
            width: CONTENT_WIDTH - 24,
            lineGap: 3.5,
          });
          const boxH = cHeight + 20;
          ensureSpace(Math.min(boxH + 10, 140));
          const cY = doc.y;
          doc
            .save()
            .roundedRect(MARGIN_LEFT, cY, CONTENT_WIDTH, boxH, 4)
            .fill('#F9FAFB')
            .restore();
          doc
            .save()
            .roundedRect(MARGIN_LEFT, cY, CONTENT_WIDTH, boxH, 4)
            .lineWidth(0.75)
            .strokeColor('#E5E7EB')
            .stroke()
            .restore();
          doc
            .font('Helvetica-Oblique')
            .fontSize(9.8)
            .fillColor('#374151')
            .text(cText, MARGIN_LEFT + 12, cY + 10, {
              width: CONTENT_WIDTH - 24,
              lineGap: 3.5,
            });
          doc.y = cY + boxH + 12;
        }

        // Code block
        if (section.codeBlock && section.codeBlock.trim()) {
          const codeText = cleanPdfText(section.codeBlock.trim());
          doc.font('Courier').fontSize(8.5);
          const codeHeight = doc.heightOfString(codeText, {
            width: CONTENT_WIDTH - 22,
            lineGap: 2.5,
          });
          const boxH = codeHeight + 18;
          if (boxH < USABLE_BOTTOM - MARGIN_TOP) {
            ensureSpace(boxH + 10);
          }
          const codeY = doc.y;
          doc
            .save()
            .roundedRect(
              MARGIN_LEFT,
              codeY,
              CONTENT_WIDTH,
              Math.min(boxH, USABLE_BOTTOM - codeY),
              4
            )
            .fill('#18181B')
            .restore();
          doc
            .font('Courier')
            .fontSize(8.5)
            .fillColor('#F4F4F5')
            .text(codeText, MARGIN_LEFT + 11, codeY + 9, {
              width: CONTENT_WIDTH - 22,
              lineGap: 2.5,
            });
          doc.y = Math.max(doc.y + 12, codeY + Math.min(boxH, USABLE_BOTTOM - codeY) + 12);
        }

        // Multi-column Table with safe pagination & repeating headers
        if (section.table && section.table.headers.length > 0) {
          const headers = section.table.headers.map(cleanPdfText);
          const rows = (section.table.rows || []).map((r) =>
            headers.map((_, idx) => cleanPdfText(r[idx] ?? ''))
          );
          const colCount = headers.length;
          const colWidth = CONTENT_WIDTH / colCount;
          const cellPadX = 7;
          const cellPadY = 6;

          const measureRowHeight = (cells: string[], isHeader: boolean) => {
            doc.font(isHeader ? 'Helvetica-Bold' : 'Helvetica').fontSize(isHeader ? 9 : 8.8);
            let maxH = 0;
            for (let c = 0; c < colCount; c++) {
              const h = doc.heightOfString(cells[c] || ' ', {
                width: colWidth - cellPadX * 2,
                lineGap: 2,
              });
              if (h > maxH) maxH = h;
            }
            return Math.max(22, maxH + cellPadY * 2);
          };

          const drawTableHeader = () => {
            const hHeight = measureRowHeight(headers, true);
            ensureSpace(hHeight + 24);
            const y = doc.y;
            doc
              .save()
              .rect(MARGIN_LEFT, y, CONTENT_WIDTH, hHeight)
              .fill('#18181B')
              .restore();
            for (let c = 0; c < colCount; c++) {
              doc
                .font('Helvetica-Bold')
                .fontSize(9)
                .fillColor('#FFFFFF')
                .text(headers[c], MARGIN_LEFT + c * colWidth + cellPadX, y + cellPadY, {
                  width: colWidth - cellPadX * 2,
                  lineGap: 2,
                });
            }
            doc.y = y + hHeight;
          };

          drawTableHeader();

          for (let r = 0; r < rows.length; r++) {
            const rowCells = rows[r];
            const rHeight = measureRowHeight(rowCells, false);
            if (doc.y + rHeight > USABLE_BOTTOM) {
              doc.addPage();
              doc.y = MARGIN_TOP;
              drawTableHeader();
            }
            const y = doc.y;
            if (r % 2 === 1) {
              doc
                .save()
                .rect(MARGIN_LEFT, y, CONTENT_WIDTH, rHeight)
                .fill('#F9FAFB')
                .restore();
            }
            doc
              .save()
              .rect(MARGIN_LEFT, y, CONTENT_WIDTH, rHeight)
              .lineWidth(0.5)
              .strokeColor('#E5E7EB')
              .stroke()
              .restore();

            for (let c = 0; c < colCount; c++) {
              if (c > 0) {
                doc
                  .save()
                  .moveTo(MARGIN_LEFT + c * colWidth, y)
                  .lineTo(MARGIN_LEFT + c * colWidth, y + rHeight)
                  .lineWidth(0.4)
                  .strokeColor('#E5E7EB')
                  .stroke()
                  .restore();
              }
              doc
                .font('Helvetica')
                .fontSize(8.8)
                .fillColor('#1F2937')
                .text(rowCells[c], MARGIN_LEFT + c * colWidth + cellPadX, y + cellPadY, {
                  width: colWidth - cellPadX * 2,
                  lineGap: 2,
                });
            }
            doc.y = y + rHeight;
          }

          doc.moveDown(0.9);
        }
      }

      // --- Running Header (Pages 2+) & Footer + Page Numbers on All Pages ---
      const range = doc.bufferedPageRange();
      const totalPages = range.count;
      const shortTitle = cleanPdfText(spec.title || 'NamelessAI Document').slice(0, 72);

      for (let i = 0; i < totalPages; i++) {
        doc.switchToPage(range.start + i);

        // Save/restore margins while drawing running headers & footers so we never trigger extra pages
        const prevBottom = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;

        if (i > 0) {
          doc
            .font('Helvetica')
            .fontSize(8)
            .fillColor('#6B7280')
            .text(shortTitle, MARGIN_LEFT, 28, {
              width: CONTENT_WIDTH - 80,
              lineBreak: false,
            });
          doc
            .font('Helvetica')
            .fontSize(8)
            .fillColor('#9CA3AF')
            .text(cleanPdfText(spec.date || ''), MARGIN_LEFT, 28, {
              width: CONTENT_WIDTH,
              align: 'right',
              lineBreak: false,
            });
          doc
            .save()
            .moveTo(MARGIN_LEFT, 42)
            .lineTo(MARGIN_LEFT + CONTENT_WIDTH, 42)
            .lineWidth(0.5)
            .strokeColor('#E5E7EB')
            .stroke()
            .restore();
        }

        // Footer divider & page numbers
        const footerY = PAGE_HEIGHT - 40;
        doc
          .save()
          .moveTo(MARGIN_LEFT, footerY - 8)
          .lineTo(MARGIN_LEFT + CONTENT_WIDTH, footerY - 8)
          .lineWidth(0.5)
          .strokeColor('#E5E7EB')
          .stroke()
          .restore();

        doc
          .font('Helvetica')
          .fontSize(8)
          .fillColor('#6B7280')
          .text('NamelessAI V5.3 PDF Studio', MARGIN_LEFT, footerY, {
            width: CONTENT_WIDTH / 2,
            lineBreak: false,
          });

        doc
          .font('Helvetica')
          .fontSize(8)
          .fillColor('#6B7280')
          .text(`Page ${i + 1} of ${totalPages}`, MARGIN_LEFT, footerY, {
            width: CONTENT_WIDTH,
            align: 'right',
            lineBreak: false,
          });

        doc.page.margins.bottom = prevBottom;
      }

      doc.on('end', () => {
        const buffer = Buffer.concat(chunks);
        resolve({ buffer, pageCount: totalPages });
      });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
