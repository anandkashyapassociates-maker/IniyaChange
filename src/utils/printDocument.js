/**
 * Prints a DOM element cleanly in an isolated hidden iframe with spacious A4 print typography.
 * Preserves the element's root layout classes (cloneNode + outerHTML) and waits for images to settle.
 */
export function printElementInIframe({
  element,
  iframeId = 'document-print-frame',
  title = 'Print Document',
  sectionGapPx = 20,
  cellPaddingY = 10,
  cellPaddingX = 12,
  extraCss = '',
}) {
  if (!element) return;

  const oldIframe = document.getElementById(iframeId);
  if (oldIframe) {
    oldIframe.remove();
  }

  const iframe = document.createElement('iframe');
  iframe.id = iframeId;
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.zIndex = '-9999';
  document.body.appendChild(iframe);

  const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
    .map((node) => node.outerHTML)
    .join('\n');

  const clone = element.cloneNode(true);
  clone.classList.add('print-document-root');

  const doc = iframe.contentWindow.document;
  doc.open();
  doc.write(`
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <base href="${window.location.origin}/" />
        <title>${title}</title>
        ${styles}
        <style>
          @page {
            size: A4 portrait;
            margin: 14mm 15mm !important;
          }
          *, *::before, *::after {
            box-sizing: border-box !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          html, body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif !important;
            color: #0f172a !important;
            width: 100% !important;
            height: auto !important;
            line-height: 1.5 !important;
          }
          .print-document-root {
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            max-height: none !important;
            overflow: visible !important;
            background: #ffffff !important;
          }
          .print-document-root > * + * {
            margin-top: ${sectionGapPx}px !important;
          }
          .print-document-root .overflow-x-auto,
          .print-document-root .overflow-y-auto {
            overflow: visible !important;
            max-height: none !important;
          }
          .print-document-root table {
            width: 100% !important;
            border-collapse: collapse !important;
          }
          .print-document-root table th,
          .print-document-root table td {
            padding: ${cellPaddingY}px ${cellPaddingX}px !important;
            line-height: 1.5 !important;
            vertical-align: top !important;
          }
          .print-document-root tr {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          .print-document-root .space-y-0\\.5 > * + * {
            margin-top: 6px !important;
          }
          .print-document-root .space-y-1 > * + * {
            margin-top: 8px !important;
          }
          .print-document-root .space-y-1\\.5 > * + * {
            margin-top: 10px !important;
          }
          .print-document-root .space-y-2 > * + * {
            margin-top: 10px !important;
          }
          .print-document-root .grid {
            gap: 14px !important;
          }
          ${extraCss}
        </style>
      </head>
      <body>
        ${clone.outerHTML}
      </body>
    </html>
  `);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (err) {
      console.error('Print error:', err);
    }
  };

  const imgs = Array.from(doc.images || []);
  if (imgs.length === 0) {
    setTimeout(triggerPrint, 350);
    return;
  }

  let printed = false;
  const printOnce = () => {
    if (printed) return;
    printed = true;
    setTimeout(triggerPrint, 150);
  };

  Promise.all(
    imgs.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise((resolve) => {
            img.addEventListener('load', resolve, { once: true });
            img.addEventListener('error', resolve, { once: true });
          })
    )
  ).then(printOnce);

  setTimeout(printOnce, 600);
}
