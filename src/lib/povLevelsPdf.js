import { jsPDF } from 'jspdf';
import { povAverage, povDistribution } from './povStats.js';

const ink = [237, 243, 250];
const muted = [167, 183, 202];
const blue = [107, 181, 235];
const violet = [196, 163, 229];
const border = [74, 91, 112];
const background = [15, 21, 31];
const card = [25, 35, 49];
const format = (value) => value == null ? '—' : value.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export function createPovPdf(rows, syncedAt, filters = {}) {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const text = (value, x, y, size = 9, color = ink, bold = false, options) => { pdf.setTextColor(...color); pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size); pdf.text(Array.isArray(value) ? value : String(value), x, y, options); };
  const footer = () => { pdf.setDrawColor(...border); pdf.line(15, height - 12, width - 15, height - 12); text('GLITNIR MANAGER  ·  PERSONAGENS', 15, height - 7, 7, muted, true); text(String(pdf.getNumberOfPages()), width - 15, height - 7, 8, muted, false, { align: 'right' }); };
  const pageHeader = (title, subtitle) => { pdf.setFillColor(...background); pdf.rect(0, 0, width, height, 'F'); text('GLITNIR MANAGER', 15, 15, 8, blue, true); text(title, 15, 27, 19, ink, true); text(subtitle, 15, 34, 8, muted); };
  const time = syncedAt && !Number.isNaN(new Date(syncedAt).getTime()) ? new Date(syncedAt).toLocaleString('pt-BR') : 'Não informada';
  const filter = filters.server === 'server_1' ? 'Server 1' : filters.server === 'server_2' ? 'Server 2' : 'Todos os servidores';
  const search = String(filters.search || '').trim();
  pageHeader('Níveis dos personagens', `Última sincronização: ${time}  ·  ${filter}  ·  ${rows.length} personagens`);
  if (search) text(`Busca: ${pdf.splitTextToSize(search, 200)[0]}`, 15, 40, 8, muted);
  const servers = ['server_1', 'server_2'].filter((server) => !filters.server || filters.server === 'todos' || filters.server === server);
  servers.forEach((server, index) => {
    const x = 15 + index * 137; const selected = rows.filter((row) => row.server === server);
    pdf.setFillColor(...card); pdf.setDrawColor(...border); pdf.setLineWidth(0.3); pdf.roundedRect(x, 45, 132, 27, 2, 2, 'FD');
    text(server === 'server_1' ? 'SERVER 1' : 'SERVER 2', x + 5, 51, 8, server === 'server_1' ? blue : violet, true);
    [['Personagens', selected.length], ['Nível médio', format(povAverage(selected, 'level'))], ['Ofício médio', format(povAverage(selected, 'craftLevel'))]].forEach(([label, value], i) => { text(label, x + 5 + i * 41, 59, 8, muted); text(value, x + 5 + i * 41, 67, 14, ink, true); });
  });
  const graph = (field, title, x) => {
    const data = povDistribution(rows, field); const gx = x + 12; const gy = 100; const gw = 108; const gh = 65;
    pdf.setFillColor(...card); pdf.setDrawColor(108, 129, 153); pdf.setLineWidth(0.55); pdf.roundedRect(x, 77, 132, 104, 2, 2, 'FD'); pdf.setLineWidth(0.3);
    text(title, x + 5, 85, 11, ink, true); text('Personagens por faixa de nível', x + 5, 91, 8, muted);
    pdf.setDrawColor(...border); pdf.line(gx, gy + gh, gx + gw, gy + gh);
    if (!data.length) { text('Nenhum nível disponível.', gx, gy + 25, 9, muted); return; }
    const max = Math.max(1, ...data.flatMap((entry) => [entry.server_1, entry.server_2]));
    for (let tick = 0; tick <= 2; tick += 1) { const value = Math.round(max * tick / 2); const ty = gy + gh - (gh - 8) * tick / 2; pdf.setDrawColor(...border); pdf.line(gx, ty, gx + gw, ty); text(value, gx - 2, ty + 1, 6, muted, false, { align: 'right' }); }
    const step = gw / data.length; const bar = Math.max(0.1, Math.min(7, step * 0.34));
    data.forEach((entry, i) => {
      const bx = gx + i * step + step / 2;
      [[entry.server_1, blue, -bar], [entry.server_2, violet, 0]].forEach(([count, color, offset]) => { if (!count) return; const h = count / max * (gh - 8); pdf.setFillColor(...color); pdf.rect(bx + offset, gy + gh - h, Math.max(0.1, bar - 0.3), h, 'F'); text(count, bx + offset + bar / 2, gy + gh - h - 1, Math.max(3, Math.min(6, step * 0.5)), color, true, { align: 'center' }); });
      if (data.length <= 12 || i % Math.ceil(data.length / 12) === 0) text(entry.faixa, bx, gy + gh + 5, Math.max(5, Math.min(7, step * 0.65)), muted, false, { align: 'center' });
    });
  };
  graph('level', 'Distribuição de níveis', 15);
  graph('craftLevel', 'Distribuição de níveis de ofício', 152);
  pdf.setFillColor(...blue); pdf.circle(19, 187, 1.5, 'F'); text('Server 1', 23, 188, 8, muted);
  pdf.setFillColor(...violet); pdf.circle(43, 187, 1.5, 'F'); text('Server 2', 47, 188, 8, muted);
  footer();
  const columns = [19, 27, 91, 153, 178, 201, 228, 258]; const widths = [9, 61, 57, 23, 20, 25, 25, 28]; let y;
  const tableHeader = () => {
    pdf.addPage(); pageHeader('Relação de personagens', `${filter}  ·  ${rows.length} resultados  ·  Última sincronização: ${time}`);
    pdf.setFillColor(...card); pdf.setDrawColor(...border); pdf.roundedRect(14, 41, width - 28, 9, 1, 1, 'FD');
    ['Pos.', 'Personagem', 'Steam ID', 'Servidor', 'Nível', 'Ofício', 'Coins', 'GlitnirCoin'].forEach((label, index) => text(label, columns[index], 47, 8, muted, true, index === 0 || index >= 3 ? { align: 'center' } : undefined)); y = 50;
  };
  tableHeader();
  for (const [position, row] of rows.entries()) {
    const values = [`${position + 1}º`, row.characterName || 'Não informado', row.steamId || 'Não identificado', row.server === 'server_1' ? 'Server 1' : row.server === 'server_2' ? 'Server 2' : 'Não informado', row.level ?? 'Não informado', row.craftLevel ?? 'Não informado', row.coins == null ? 'Não informado' : format(row.coins), row.glitnirCoin == null ? 'Não informado' : format(row.glitnirCoin)];
    pdf.setFontSize(8); const lines = values.map((value, index) => pdf.splitTextToSize(String(value), widths[index]));
    const lineHeight = 3.8;
    const rowHeight = Math.max(9, Math.max(...lines.map((value) => value.length)) * lineHeight + 5);
    if (y + rowHeight > height - 18) { footer(); tableHeader(); }
    pdf.setDrawColor(...border); pdf.setLineWidth(0.25); pdf.rect(14, y, width - 28, rowHeight);
    lines.forEach((value, index) => {
      const baseline = y + (rowHeight - (value.length - 1) * lineHeight) / 2 + 1;
      text(value, columns[index], baseline, 8, index === 1 ? ink : muted, false, index === 0 || index >= 3 ? { align: 'center' } : undefined);
    });
    y += rowHeight;
  }
  footer();
  return pdf;
}

export function downloadPovPdf(rows, syncedAt, filters) { createPovPdf(rows, syncedAt, filters).save('personagens-niveis-pov.pdf'); }
