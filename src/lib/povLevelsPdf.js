import { jsPDF } from 'jspdf';

export function createPovPdf(rows, syncedAt) {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const bottom = pdf.internal.pageSize.getHeight() - 15;
  const columns = [12, 95, 155, 195, 235];
  let y = 0;
  const header = () => {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15); pdf.text('Personagens — Níveis do PoV', 12, 15);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9);
    pdf.text(`Última sincronização: ${syncedAt ? new Date(syncedAt).toLocaleString('pt-BR') : 'Não informada'} · ${rows.length} personagens`, 12, 22);
    y = 30;
    pdf.setFillColor(235, 239, 245); pdf.rect(10, y - 5, pageWidth - 20, 9, 'F');
    pdf.setFont('helvetica', 'bold');
    ['Personagem', 'Steam ID', 'Servidor', 'Nível', 'Nível de ofício'].forEach((label, index) => pdf.text(label, columns[index], y));
    pdf.setFont('helvetica', 'normal'); y += 9;
  };
  header();
  for (const row of rows) {
    const values = [row.characterName || 'Não informado', row.steamId || 'Não identificado', row.server === 'server_1' ? 'Server 1' : 'Server 2', String(row.level ?? 'Não informado'), String(row.craftLevel ?? 'Não informado')];
    const widths = [80, 58, 38, 38, 48];
    const lines = values.map((value, index) => pdf.splitTextToSize(String(value), widths[index]));
    const height = Math.max(...lines.map((value) => value.length)) * 4 + 3;
    if (y + height > bottom) { pdf.addPage(); header(); }
    lines.forEach((value, index) => pdf.text(value, columns[index], y));
    y += height; pdf.setDrawColor(225, 230, 235); pdf.line(10, y - 3, pageWidth - 10, y - 3);
  }
  return pdf;
}

export function downloadPovPdf(rows, syncedAt) { createPovPdf(rows, syncedAt).save('personagens-niveis-pov.pdf'); }
