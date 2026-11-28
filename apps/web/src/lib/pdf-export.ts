import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

/**
 * Exports any RTL Arabic printable DOM container to a clean A4 PDF
 * without Arabic glyph/shaping distortion by rasterizing crisp DOM typography.
 */
export async function exportElementToA4Pdf(
  element: HTMLElement,
  filename: string,
  orientation: "landscape" | "portrait" = "landscape"
) {
  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: "#ffffff",
    onclone: (doc) => {
      // Tailwind v4 uses oklch()/lab() colors which html2canvas cannot parse.
      // The sheet is fully inline-styled, so drop all stylesheets in the clone.
      doc.querySelectorAll('style, link[rel="stylesheet"]').forEach((n) => n.remove());
      doc.documentElement.style.background = "#ffffff";
      doc.body.style.background = "#ffffff";
      doc.body.style.color = "#0f172a";
    },
  });

  const imgData = canvas.toDataURL("image/jpeg", 0.92);
  const pdf = new jsPDF({
    orientation,
    unit: "mm",
    format: "a4",
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 8;
  const maxW = pageWidth - margin * 2;
  const maxH = pageHeight - margin * 2;

  const imgRatio = canvas.width / canvas.height;
  let renderW = maxW;
  let renderH = renderW / imgRatio;
  if (renderH > maxH) {
    renderH = maxH;
    renderW = renderH * imgRatio;
  }

  const x = (pageWidth - renderW) / 2;
  const y = margin;
  pdf.addImage(imgData, "JPEG", x, y, renderW, renderH);
  pdf.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}
