export function povAverage(rows, field) {
  const values = rows.map((row) => row[field]).filter((value) => typeof value === 'number' && Number.isFinite(value));
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

export function povDistribution(rows, field) {
  const buckets = new Map();
  for (const row of rows) {
    const value = row[field];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 1 || !['server_1', 'server_2'].includes(row.server)) continue;
    const start = Math.floor(value / 10) * 10;
    const bucket = buckets.get(start) || { faixa: start === 0 ? '1–9' : `${start}–${start + 9}`, server_1: 0, server_2: 0 };
    bucket[row.server] += 1;
    buckets.set(start, bucket);
  }
  return [...buckets].sort((a, b) => a[0] - b[0]).map(([, bucket]) => bucket);
}
