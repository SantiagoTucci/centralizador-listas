import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatPrice } from '../utils/formatters';
import { getQuickCartItemCount, getQuickCartTotals } from '../utils/quickCart';
import type { QuickCartItem } from '../utils/quickCart';

const NAVY: [number, number, number] = [23, 37, 84];
const ORANGE: [number, number, number] = [249, 115, 22];

type QuickCartPdfRow = [string, string, string, string, string];

export const QUICK_CART_PDF_COLUMNS: QuickCartPdfRow = [
  'Código',
  'Producto / Descripción',
  'Cant.',
  'Precio Unit.',
  'Subtotal',
];
export const QUICK_CART_PDF_BUSINESS_NAME = 'Ferretería Ferresur';
export const QUICK_CART_PDF_ADDRESS = 'Domingo Olivera 1286, Ituzaingó, Buenos Aires';
export const QUICK_CART_PDF_TOTAL_LABEL = 'Total';
export const QUICK_CART_PDF_LEGEND =
  'Presupuesto no válido como factura. Los precios están sujetos a modificación sin previo aviso.';

export function buildQuickCartPdfContent(items: QuickCartItem[]) {
  return {
    itemCount: getQuickCartItemCount(items),
    rows: items.map(
      (item): QuickCartPdfRow => [
        item.code || '—',
        item.name,
        String(item.quantity),
        formatPrice(item.price, item.currency),
        formatPrice(item.price * item.quantity, item.currency),
      ]
    ),
    totals: getQuickCartTotals(items),
  };
}

export function formatQuickCartPdfDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function getQuickCartPdfFilename(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `Presupuesto-Ferreteria-Ferresur-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}.pdf`;
}

export function downloadQuickCartPdf(items: QuickCartItem[], emittedAt = new Date()): void {
  const content = buildQuickCartPdfContent(items);
  const doc = new jsPDF({ format: 'a4', unit: 'mm' });
  const pageWidth = doc.internal.pageSize.getWidth();

  const drawHeader = () => {
    doc.setFillColor(...NAVY);
    doc.rect(0, 0, pageWidth, 38, 'F');
    doc.setFillColor(...ORANGE);
    doc.rect(14, 8, 2, 22, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.text(QUICK_CART_PDF_BUSINESS_NAME, 21, 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(QUICK_CART_PDF_ADDRESS, 21, 23);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('PRESUPUESTO', pageWidth - 14, 14, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.text(`Emisión: ${formatQuickCartPdfDate(emittedAt)}`, pageWidth - 14, 21, {
      align: 'right',
    });
    doc.setFontSize(10.5);
    doc.text(`Cantidad de artículos: ${content.itemCount}`, pageWidth - 14, 29, {
      align: 'right',
    });
  };

  let lastTableY = 45;
  drawHeader();
  autoTable(doc, {
    head: [QUICK_CART_PDF_COLUMNS],
    body: content.rows,
    startY: 45,
    margin: { top: 45, right: 14, bottom: 22, left: 14 },
    styles: {
      font: 'helvetica',
      fontSize: 10,
      cellPadding: { top: 3.5, right: 2.8, bottom: 3.5, left: 2.8 },
      textColor: NAVY,
      overflow: 'linebreak',
      valign: 'middle',
      lineColor: [226, 232, 240],
      lineWidth: 0.1,
    },
    headStyles: {
      fillColor: NAVY,
      textColor: 255,
      fontStyle: 'bold',
      fontSize: 10,
      cellPadding: { top: 4, right: 2.8, bottom: 4, left: 2.8 },
      valign: 'middle',
      lineColor: NAVY,
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 25 },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 15, halign: 'right' },
      3: { cellWidth: 34, halign: 'right' },
      4: { cellWidth: 34, halign: 'right' },
    },
    willDrawPage: drawHeader,
    didDrawPage: (data) => {
      if (data.cursor) lastTableY = data.cursor.y;
    },
  });

  const totalsHeight = content.totals.length === 1 ? 18 : 12 + content.totals.length * 8;
  if (lastTableY + totalsHeight > doc.internal.pageSize.getHeight() - 22) {
    doc.addPage();
    drawHeader();
  }

  const totalsTop =
    doc.getNumberOfPages() > 1 && lastTableY + totalsHeight > 275 ? 42 : lastTableY + 5;
  doc.setFillColor(255, 247, 237);
  doc.setDrawColor(...ORANGE);
  doc.roundedRect(14, totalsTop, pageWidth - 28, totalsHeight, 2, 2, 'FD');
  doc.setTextColor(...NAVY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(QUICK_CART_PDF_TOTAL_LABEL, 19, totalsTop + 10);

  if (content.totals.length === 1) {
    doc.setTextColor(5, 150, 105);
    doc.setFontSize(17);
    doc.text(
      formatPrice(content.totals[0].amount, content.totals[0].currency),
      pageWidth - 19,
      totalsTop + 10,
      { align: 'right' }
    );
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    content.totals.forEach((total, index) => {
      const y = totalsTop + 10 + index * 8;
      if (index === 0) {
        doc.setTextColor(...NAVY);
      }
      doc.text(formatPrice(total.amount, total.currency), pageWidth - 19, y, {
        align: 'right',
      });
    });
  }

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(226, 232, 240);
    doc.line(14, 281, pageWidth - 14, 281);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(QUICK_CART_PDF_LEGEND, 14, 286);
    doc.text(`Página ${page} de ${pageCount}`, pageWidth - 14, 286, { align: 'right' });
  }

  doc.save(getQuickCartPdfFilename(emittedAt));
}
