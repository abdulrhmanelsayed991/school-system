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
  });

  const imgData = canvas.toDataURL("image/png");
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
  pdf.addImage(imgData, "PNG", x, y, renderW, renderH);
  pdf.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}
