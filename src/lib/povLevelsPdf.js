import { jsPDF } from 'jspdf';
import { povAverage, povDistribution } from './povStats.js';

const ink = [27, 39, 55];
const muted = [93, 108, 126];
const blue = [76, 129, 184];
const violet = [145, 116, 176];
const format = (value) => value == null ? '—' : value.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export function createPovPdf(rows, syncedAt, filters = {}) {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const text = (value, x, y, size = 9, color = ink, bold = false, options) => { pdf.setTextColor(...color); pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size); pdf.text(Array.isArray(value) ? value : String(value), x, y, options); };
  const footer = () => { pdf.setDrawColor(220, 226, 233); pdf.line(15, height - 12, width - 15, height - 12); text('GLITNIR MANAGER  ·  PERSONAGENS', 15, height - 7, 7, muted, true); text(String(pdf.getNumberOfPages()), width - 15, height - 7, 8, muted, false, { align: 'right' }); };
  const pageHeader = (title, subtitle) => { text('GLITNIR MANAGER', 15, 15, 8, blue, true); text(title, 15, 27, 19, ink, true); text(subtitle, 15, 34, 8, muted); };
  const time = syncedAt && !Number.isNaN(new Date(syncedAt).getTime()) ? new Date(syncedAt).toLocaleString('pt-BR') : 'Não informada';
  const filter = filters.server === 'server_1' ? 'Server 1' : filters.server === 'server_2' ? 'Server 2' : 'Todos os servidores';
  const search = String(filters.search || '').trim();
  pageHeader('Níveis dos personagens', `Última sincronização: ${time}  ·  ${filter}  ·  ${rows.length} personagens`);
  if (search) text(`Busca: ${pdf.splitTextToSize(search, 200)[0]}`, 15, 40, 8, muted);
  const servers = ['server_1', 'server_2'].filter((server) => !filters.server || filters.server === 'todos' || filters.server === server);
  servers.forEach((server, index) => {
    const x = 15 + index * 137; const selected = rows.filter((row) => row.server === server);
    pdf.setFillColor(245, 248, 251); pdf.roundedRect(x, 45, 132, 27, 2, 2, 'F');
    text(server === 'server_1' ? 'SERVER 1' : 'SERVER 2', x + 5, 51, 8, server === 'server_1' ? blue : violet, true);
    [['Personagens', selected.length], ['Nível médio', format(povAverage(selected, 'level'))], ['Ofício médio', format(povAverage(selected, 'craftLevel'))]].forEach(([label, value], i) => { text(label, x + 5 + i * 41, 59, 8, muted); text(value, x + 5 + i * 41, 67, 14, ink, true); });
  });
  const graph = (field, title, x) => {
    const data = povDistribution(rows, field); const gx = x + 9; const gy = 96; const gw = 112; const gh = 72;
    text(title, x, 84, 12, ink, true); text('Personagens por faixa de nível', x, 90, 8, muted);
    pdf.setDrawColor(221, 227, 234); pdf.line(gx, gy + gh, gx + gw, gy + gh);
    if (!data.length) { text('Nenhum nível disponível.', gx, gy + 25, 9, muted); return; }
    const max = Math.max(1, ...data.flatMap((entry) => [entry.server_1, entry.server_2]));
    const step = gw / data.length; const bar = Math.min(7, step * 0.34);
    data.forEach((entry, i) => {
      const bx = gx + i * step + step / 2;
      [[entry.server_1, blue, -bar], [entry.server_2, violet, 0]].forEach(([count, color, offset]) => { if (!count) return; const h = count / max * (gh - 8); pdf.setFillColor(...color); pdf.rect(bx + offset, gy + gh - h, bar - 0.4, h, 'F'); });
      if (data.length <= 12 || i % Math.ceil(data.length / 12) === 0) text(entry.faixa, bx, gy + gh + 5, Math.max(5, Math.min(7, step * 0.65)), muted, false, { align: 'center' });
    });
    text(`Máximo: ${max} personagem(ns) por servidor`, gx, gy + gh + 12, 7, muted);
  };
  graph('level', 'Distribuição de níveis', 15);
  graph('craftLevel', 'Distribuição de níveis de ofício', 152);
  pdf.setFillColor(...blue); pdf.circle(19, 187, 1.5, 'F'); text('Server 1', 23, 188, 8, muted);
  pdf.setFillColor(...violet); pdf.circle(43, 187, 1.5, 'F'); text('Server 2', 47, 188, 8, muted);
  text('Níveis não informados não entram nas médias ou nos gráficos.', 100, 188, 8, muted);
  footer();
  const columns = [16, 98, 158, 196, 231]; const widths = [78, 57, 35, 32, 49]; let y;
  const tableHeader = () => {
    pdf.addPage(); pageHeader('Relação de personagens', `${filter}  ·  ${rows.length} resultados  ·  Última sincronização: ${time}`);
    pdf.setFillColor(240, 244, 248); pdf.roundedRect(14, 41, width - 28, 9, 1, 1, 'F');
    ['Personagem', 'Steam ID', 'Servidor', 'Nível', 'Nível de ofício'].forEach((label, index) => text(label, columns[index], 47, 8, muted, true)); y = 57;
  };
  tableHeader();
  for (const row of rows) {
    const values = [row.characterName || 'Não informado', row.steamId || 'Não identificado', row.server === 'server_1' ? 'Server 1' : row.server === 'server_2' ? 'Server 2' : 'Não informado', row.level ?? 'Não informado', row.craftLevel ?? 'Não informado'];
    pdf.setFontSize(8); const lines = values.map((value, index) => pdf.splitTextToSize(String(value), widths[index]));
    const rowHeight = Math.max(...lines.map((value) => value.length)) * 3.8 + 4;
    if (y + rowHeight > height - 18) { footer(); tableHeader(); }
    lines.forEach((value, index) => text(value, columns[index], y, 8, index === 0 ? ink : muted));
    y += rowHeight; pdf.setDrawColor(234, 238, 242); pdf.line(15, y - 3, width - 15, y - 3);
  }
  footer();
  return pdf;
}

export function downloadPovPdf(rows, syncedAt, filters) { createPovPdf(rows, syncedAt, filters).save('personagens-niveis-pov.pdf'); }
