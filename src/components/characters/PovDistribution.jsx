import React from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { povDistribution } from '@/lib/povStats';

function Distribution({ rows, field, title }) {
  const data = povDistribution(rows, field);
  return <section className="rounded-xl border border-border bg-card p-5 sm:p-6"><h3 className="text-base font-semibold text-foreground">{title}</h3><p className="mt-1 text-sm text-muted-foreground">Personagens por faixa de nível e servidor</p><div className="mt-6 h-72">{data.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={data} margin={{ left: -15, right: 12, top: 4 }} barGap={4}><CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.5} /><XAxis dataKey="faixa" axisLine={false} tickLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} tickMargin={10} /><YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} /><Tooltip cursor={{ fill: 'hsl(var(--secondary))', opacity: 0.45 }} contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, color: 'hsl(var(--foreground))' }} /><Legend iconType="circle" wrapperStyle={{ paddingTop: 12, fontSize: 12 }} /><Bar dataKey="server_1" name="Server 1" fill="#6e9fd1" radius={[4, 4, 0, 0]} maxBarSize={36} /><Bar dataKey="server_2" name="Server 2" fill="#a48ac6" radius={[4, 4, 0, 0]} maxBarSize={36} /></BarChart></ResponsiveContainer> : <p className="pt-20 text-center text-sm text-muted-foreground">Nenhum nível disponível.</p>}</div><p className="mt-2 text-xs text-muted-foreground">Níveis não informados não entram na distribuição.</p></section>;
}

export default function PovDistribution({ rows }) {
  return <div className="mb-6 grid gap-4 xl:grid-cols-2"><Distribution rows={rows} field="level" title="Distribuição de níveis" /><Distribution rows={rows} field="craftLevel" title="Distribuição de níveis de ofício" /></div>;
}
