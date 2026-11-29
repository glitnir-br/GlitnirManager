import React, { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const valid = (value) => typeof value === 'number' && Number.isFinite(value);
const average = (rows, field) => {
  const values = rows.map((row) => row[field]).filter(valid);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
};
const format = (value) => value == null ? '—' : value.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const tooltipStyle = { background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8 };
const matches = (row, server, search) => (server === 'todos' || row.server === server) && `${row.characterName || ''} ${row.steamId || ''}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'));

function ChartCard({ title, description, children }) {
  return <section className="rounded-xl border border-border bg-card p-5"><h3 className="font-semibold">{title}</h3><p className="mt-1 text-xs text-muted-foreground">{description}</p><div className="mt-5 h-64">{children}</div></section>;
}

function Distribution({ rows, field, title, color }) {
  const buckets = new Map();
  for (const row of rows) {
    const value = row[field];
    if (!valid(value) || value < 0) continue;
    const start = Math.floor(Math.max(1, value) / 10) * 10;
    buckets.set(start, (buckets.get(start) || 0) + 1);
  }
  const data = [...buckets].sort((a, b) => a[0] - b[0]).map(([start, count]) => ({ faixa: start === 0 ? '1–9' : `${start}–${start + 9}`, count }));
  return <ChartCard title={title} description="Personagens por faixa de 10 níveis; valores ausentes são ignorados.">{data.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={data} margin={{ left: -20, right: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" /><XAxis dataKey="faixa" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} /><Tooltip contentStyle={tooltipStyle} formatter={(value) => [value, 'Personagens']} /><Bar dataKey="count" fill={color} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer> : <p className="pt-16 text-center text-sm text-muted-foreground">Nenhum nível disponível.</p>}</ChartCard>;
}

export default function PovCharts({ rows, server, search }) {
  const [ranking, setRanking] = useState('level');
  const selected = rows.filter((row) => matches(row, server, search));
  const top = selected.filter((row) => valid(row[ranking])).sort((a, b) => b[ranking] - a[ranking] || String(a.characterName).localeCompare(String(b.characterName), 'pt-BR')).slice(0, 10).map((row) => ({ name: row.characterName, value: row[ranking], steamId: row.steamId, server: row.server }));
  return <div className="mb-6 space-y-4">
    <div className="grid gap-3 md:grid-cols-2">{['server_1', 'server_2'].filter((item) => server === 'todos' || server === item).map((item) => { const data = selected.filter((row) => row.server === item); return <section key={item} className="rounded-xl border border-border bg-card p-5"><h3 className="font-semibold">{item === 'server_1' ? 'Server 1' : 'Server 2'}</h3><div className="mt-4 grid grid-cols-3 gap-3"><div><p className="text-xs text-muted-foreground">Personagens</p><strong className="text-xl">{data.length}</strong></div><div><p className="text-xs text-muted-foreground">Nível médio</p><strong className="text-xl">{format(average(data, 'level'))}</strong></div><div><p className="text-xs text-muted-foreground">Ofício médio</p><strong className="text-xl">{format(average(data, 'craftLevel'))}</strong></div></div></section>; })}</div>
    <div className="grid gap-4 xl:grid-cols-2"><Distribution rows={selected} field="level" title="Distribuição de níveis" color="#60a5fa" /><Distribution rows={selected} field="craftLevel" title="Distribuição de níveis de ofício" color="#a78bfa" /></div>
    <div className="grid gap-4 xl:grid-cols-2"><ChartCard title="Top 10 personagens" description="Selecione o nível para comparar os maiores valores."><div className="flex h-full flex-col"><select aria-label="Nível do ranking" value={ranking} onChange={(event) => setRanking(event.target.value)} className="mb-2 h-9 self-start rounded-md border border-input bg-background px-2 text-sm"><option value="level">Nível</option><option value="craftLevel">Nível de ofício</option></select>{top.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={top} layout="vertical" margin={{ left: 10, right: 20 }}><XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} /><YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 11 }} /><Tooltip contentStyle={tooltipStyle} formatter={(value) => [value, ranking === 'level' ? 'Nível' : 'Ofício']} labelFormatter={(_, payload) => payload?.[0]?.payload ? `${payload[0].payload.name} · ${payload[0].payload.steamId || 'Steam ID não identificado'} · ${payload[0].payload.server === 'server_1' ? 'Server 1' : 'Server 2'}` : ''} /><Bar dataKey="value" fill="#60a5fa" radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer> : <p className="pt-12 text-center text-sm text-muted-foreground">Nenhum nível disponível.</p>}</div></ChartCard>
    </div>
  </div>;
}
