'use client';

/**
 * Utilidades de exportación de reportes (CSV para Excel + PDF vía impresión del navegador).
 * No requiere librerías externas.
 */

/** Descarga un CSV generado localmente desde un array de filas. */
export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const escape = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const csv = [
    headers.map(escape).join(','),
    ...rows.map((row) => row.map(escape).join(',')),
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Abre una ventana de impresión con una tabla HTML (el usuario puede guardar como PDF). */
export function printToPdf(title: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const tableRows = rows
    .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(String(cell ?? ''))}</td>`).join('')}</tr>`)
    .join('');

  const thead = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');

  const html = `
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  body { font-family: 'Montserrat', 'Segoe UI', sans-serif; font-size: 11px; color: #111; }
  h1 { font-size: 16px; margin: 0 0 8px 0; color: #111; }
  .subtitle { font-size: 11px; color: #666; margin-bottom: 12px; }
  table { border-collapse: collapse; width: 100%; }
  th { background: #f3f4f6; border: 1px solid #d1d5db; text-align: left; padding: 6px 8px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; }
  td { border: 1px solid #d1d5db; padding: 5px 8px; font-size: 10px; }
  tr:nth-child(even) td { background: #f9fafb; }
  .footer { margin-top: 16px; font-size: 9px; color: #666; border-top: 1px solid #e5e7eb; padding-top: 6px; }
  @media print { button, a, .no-print { display: none !important; } }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="subtitle">Generado por ReenWhats • ${new Date().toLocaleString('es-ES')}</div>
  <table>
    <thead><tr>${thead}</tr></thead>
    <tbody>${tableRows}</tbody>
  </table>
  <div class="footer">Reporte generado desde ReenWhats SAAS</div>
  <script>window.print();</script>
</body>
</html>
  `;

  const win = window.open('', '_print');
  if (!win) return;
  win.document.write(html);
  win.document.close();
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.appendChild(document.createTextNode(text));
  return div.innerHTML;
}

/** Descarga un archivo desde una URL del backend (CSV del servidor). */
export async function downloadFromUrl(url: string, filename: string): Promise<void> {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Error ${response.status} al descargar`);
    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(blobUrl);
  } catch (error) {
    throw error;
  }
}
