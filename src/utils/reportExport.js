import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

function sanitizeFilename(name) {
  return String(name || 'report')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'report';
}

function csvEscape(val) {
  if (val === null || val === undefined) return '""';
  const str = String(val).replace(/"/g, '""');
  return `"${str}"`;
}

function formatCellForPdf(val) {
  if (val === null || val === undefined) return '';
  // Built-in jsPDF Helvetica cannot encode U+20B9 (₹); map cleanly to Rs.
  return String(val).replace(/₹\s*/g, 'Rs. ').replace(/★/g, '*');
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Export tabular report data to Excel (.xlsx), PDF (.pdf), or CSV (.csv).
 */
export function exportReport({
  format = 'excel',
  title = 'Clinical Report',
  subtitle = '',
  filename = 'report',
  headers = [],
  rows = [],
  footerRow = null,
  kpis = [],
}) {
  const safeBase = sanitizeFilename(filename);
  const generatedAt = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  if (format === 'csv') {
    const csvLines = [headers.map(csvEscape).join(',')];
    rows.forEach((r) => {
      csvLines.push(r.map(csvEscape).join(','));
    });
    if (Array.isArray(footerRow) && footerRow.length > 0) {
      csvLines.push(footerRow.map(csvEscape).join(','));
    }
    const bom = '\uFEFF';
    const blob = new Blob([bom + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    downloadBlob(blob, `${safeBase}.csv`);
    return;
  }

  if (format === 'excel' || format === 'xlsx') {
    const aoa = [];
    aoa.push([title]);
    if (subtitle) aoa.push([subtitle]);
    aoa.push([`Generated on: ${generatedAt}`]);

    if (Array.isArray(kpis) && kpis.length > 0) {
      aoa.push([]);
      aoa.push(kpis.map((k) => `${k.label}: ${k.value}`));
    }

    aoa.push([]);
    aoa.push(headers);
    rows.forEach((r) => aoa.push(r));
    if (Array.isArray(footerRow) && footerRow.length > 0) {
      aoa.push(footerRow);
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const colWidths = headers.map((h, colIdx) => {
      let maxLen = String(h || '').length;
      rows.forEach((r) => {
        const len = String(r?.[colIdx] ?? '').length;
        if (len > maxLen) maxLen = len;
      });
      if (Array.isArray(footerRow)) {
        const fLen = String(footerRow[colIdx] ?? '').length;
        if (fLen > maxLen) maxLen = fLen;
      }
      return { wch: Math.min(48, Math.max(12, maxLen + 3)) };
    });
    ws['!cols'] = colWidths;

    const wb = XLSX.utils.book_new();
    const sheetName = String(title || 'Report')
      .replace(/[\\/?*[\]:]/g, ' ')
      .trim()
      .slice(0, 31) || 'Report';
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    XLSX.writeFile(wb, `${safeBase}.xlsx`);
    return;
  }

  if (format === 'pdf') {
    const useLandscape = headers.length >= 7;
    const doc = new jsPDF({
      orientation: useLandscape ? 'landscape' : 'portrait',
      unit: 'pt',
      format: 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const marginX = 28;

    // Header band
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageWidth, 64, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(formatCellForPdf(title), marginX, 27);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225);
    const subText = subtitle
      ? `${formatCellForPdf(subtitle)}   |   Generated: ${generatedAt}`
      : `Iniya Aesthetics & Wellness   |   Generated: ${generatedAt}`;
    doc.text(subText.slice(0, 145), marginX, 46);

    let cursorY = 78;

    // Optional KPI summary strip
    if (Array.isArray(kpis) && kpis.length > 0) {
      const kpiText = kpis
        .map((k) => `${formatCellForPdf(k.label)}: ${formatCellForPdf(k.value)}`)
        .join('   •   ');
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      const wrappedKpi = doc.splitTextToSize(kpiText, pageWidth - marginX * 2 - 16);
      const boxHeight = Math.max(24, wrappedKpi.length * 12 + 12);
      doc.roundedRect(marginX, cursorY, pageWidth - marginX * 2, boxHeight, 4, 4, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
      doc.text(wrappedKpi, marginX + 8, cursorY + 15);
      cursorY += boxHeight + 12;
    }

    const bodyRows = rows.map((r) => r.map(formatCellForPdf));
    const footRows =
      Array.isArray(footerRow) && footerRow.length > 0
        ? [footerRow.map(formatCellForPdf)]
        : undefined;

    autoTable(doc, {
      startY: cursorY,
      head: [headers.map(formatCellForPdf)],
      body: bodyRows,
      foot: footRows,
      margin: { left: marginX, right: marginX, bottom: 34 },
      styles: {
        font: 'helvetica',
        fontSize: headers.length > 12 ? 6.5 : headers.length > 8 ? 7.5 : 8.5,
        cellPadding: headers.length > 11 ? 3 : 5,
        textColor: [30, 41, 59],
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      didDrawPage: (hookData) => {
        const pageCount = doc.internal.getNumberOfPages();
        const pageH = doc.internal.pageSize.getHeight();
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(
          `Page ${hookData.pageNumber} of ${pageCount}`,
          pageWidth - marginX,
          pageH - 16,
          { align: 'right' }
        );
      },
    });

    doc.save(`${safeBase}.pdf`);
  }
}
