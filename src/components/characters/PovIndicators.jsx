import React from 'react';
import { povAverage } from '@/lib/povStats';
const format = (value) => value == null ? '—' : value.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
export default function PovIndicators({ rows, server }) {
  return <div className="mb-4 grid gap-3 md:grid-cols-2">{['server_1', 'server_2'].filter((item) => server === 'todos' || server === item).map((item) => {
    const selected = rows.filter((row) => row.server === item);
    return <section key={item} className="rounded-xl border border-border bg-card p-5"><h3 className="text-sm font-semibold">{item === 'server_1' ? 'Server 1' : 'Server 2'}</h3><div className="mt-4 grid grid-cols-3 gap-3">{[['Personagens', selected.length], ['Nível médio', format(povAverage(selected, 'level'))], ['Ofício médio', format(povAverage(selected, 'craftLevel'))]].map(([label, value]) => <div key={label}><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold">{value}</p></div>)}</div></section>;
  })}</div>;
}
