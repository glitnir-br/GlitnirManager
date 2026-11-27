import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { base44, supabase } from '@/api/dbClient';
import { SERVERS, useServer } from '@/lib/ServerContext';
import { VIP_PACKAGES, VIP_MOUNTS, vipItems } from '@/lib/vipPackages';
import { Button } from '@/components/ui/button';
import { Check, ChevronsUpDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem } from '@/components/ui/command';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '@/components/ui/alert-dialog';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';

async function api(body) {
  if (!supabase) throw new Error('A entrega exige conexão com o Supabase.');
  const { data } = await supabase.auth.getSession();
  const response = await fetch('/api/vip-deliveries', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` }, body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Falha na entrega VIP.');
  return result;
}
const delivered = (status) => ['entregue', 'verificada_entregue'].includes(status);
const labels = { em_processamento: 'Em processamento', entregue: 'Entregue', falhou: 'Falhou', resultado_incerto: 'Resultado incerto', verificada_entregue: 'Conferida: entregue', verificada_nao_entregue: 'Conferida: não entregue' };
const selectClass = 'mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm';

export default function VipDeliveries() {
  const { server, setServer } = useServer();
  const client = useQueryClient();
  const [playerId, setPlayerId] = useState('');
  const [playerOpen, setPlayerOpen] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [packageKey, setPackageKey] = useState('midgard');
  const [mount, setMount] = useState('');
  const [operationKey, setOperationKey] = useState(() => crypto.randomUUID());
  const [message, setMessage] = useState('');
  const { data: players = [], error: playersError } = useQuery({ queryKey: ['players', server], queryFn: () => base44.entities.Player.filter({ server }) });
  const { data, error, isLoading } = useQuery({ queryKey: ['vip-deliveries', server], queryFn: () => api({ action: 'list', server }), refetchInterval: 15000 });
  const refresh = () => { client.invalidateQueries({ queryKey: ['vip-deliveries', server] }); client.invalidateQueries({ queryKey: ['item-deliveries', server] }); };
  const send = useMutation({ mutationFn: async (batch) => {
    for (const item of batch.items) {
      const prior = batch.deliveries.find((row) => row.prefab === item.prefab);
      if (delivered(prior?.status)) continue;
      setMessage(`Enviando ${item.name} para ${batch.character_name}...`);
      await api({ action: 'send', server: batch.server, batchId: batch.id, prefab: item.prefab });
      refresh();
    }
  }, onSuccess: () => setMessage('Pacote entregue pelo correio do jogo.'), onError: () => setMessage('Entrega interrompida. Confira os itens no histórico.'), onSettled: refresh });
  const create = useMutation({ mutationFn: async () => {
    const { batch } = await api({ action: 'create', server, playerId, packageKey, mount: packageKey === 'ragnarok' ? mount : null, operationKey });
    setOperationKey(crypto.randomUUID());
    setPlayerId('');
    await send.mutateAsync({ ...batch, deliveries: [] });
  }, onSettled: refresh });
  const resolve = useMutation({ mutationFn: (body) => api({ action: 'resolve', ...body }), onSettled: refresh });
  const busy = create.isPending || send.isPending || resolve.isPending;
  const preview = packageKey === 'ragnarok' && !mount ? [...VIP_PACKAGES.ragnarok.items, { prefab: 'ring', name: 'Um anel à escolha (selecione abaixo)', quantity: 1 }, { prefab: 'GlitnirCoin', name: 'Moedas Glitnir', quantity: 15 }] : vipItems(packageKey, packageKey === 'ragnarok' ? mount : null);
  const selectedPlayer = players.find((player) => player.id === playerId);
  const playerLabel = (player) => `${player.personagens?.filter(Boolean)?.join(', ') || player.nick || 'Sem nome'} · ${player.steamid}`;
  const confirmSend = (batch) => {
    const player = batch || players.find((entry) => entry.id === playerId);
    if (!player || busy) return;
    const name = batch?.character_name || player.personagens?.filter(Boolean)?.join(', ') || player.nick || player.steamid;
    const pack = VIP_PACKAGES[batch?.package_key || packageKey].name;
    const targetServer = SERVERS.find((entry) => entry.value === (batch?.server || server))?.label;
    setConfirmation({ title: 'Confirmar envio do pacote', description: `Enviar ${batch ? 'os itens pendentes do' : 'o'} pacote ${pack} para ${name} (${player.steamid}) no ${targetServer}?`, actionLabel: 'Confirmar envio', action: () => {
      setMessage('');
      if (batch) send.mutate(batch); else create.mutate();
    } });
  };
  const decide = (batch, row, resolution) => {
    setConfirmation({ title: 'Confirmar conferência no jogo', description: `Você conferiu no jogo que ${row.friendly_name} ${resolution === 'verificada_entregue' ? 'foi entregue' : 'não foi entregue'} para ${batch.character_name}?`, actionLabel: 'Confirmar conferência', action: () => resolve.mutate({ server: batch.server, batchId: batch.id, prefab: row.prefab, resolution }) });
  };
  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-2xl font-bold">Entregas VIP</h1><p className="mt-1 text-sm text-muted-foreground">Glitnir Awakening · Entrega pelo correio do jogo.</p></div><div><Label htmlFor="vip-server">Servidor</Label><select id="vip-server" className={selectClass} disabled={busy} value={server} onChange={(event) => { setServer(event.target.value); setPlayerId(''); setMessage(''); }}>{SERVERS.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}</select></div></div>
    <Card className="space-y-4 p-5"><h2 className="font-semibold">Nova entrega</h2><div className="grid gap-4 sm:grid-cols-2"><div className="min-w-0 space-y-2"><Label htmlFor="vip-player">Jogador</Label>
      <Popover open={playerOpen} onOpenChange={setPlayerOpen}><PopoverTrigger asChild><Button id="vip-player" variant="outline" role="combobox" aria-expanded={playerOpen} aria-controls="vip-player-list" disabled={busy} className="w-full justify-between font-normal"><span className="truncate">{selectedPlayer ? playerLabel(selectedPlayer) : 'Buscar e selecionar jogador...'}</span><ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" /></Button></PopoverTrigger><PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0"><Command><CommandInput placeholder="Nome, personagem ou Steam ID" aria-label="Buscar jogador" /><CommandList id="vip-player-list"><CommandEmpty>Nenhum jogador encontrado.</CommandEmpty><CommandGroup>{players.map((player) => <CommandItem key={player.id} value={`${player.id} ${player.nick || ''} ${player.personagens?.filter(Boolean)?.join(' ') || ''} ${player.steamid}`} onSelect={() => { setPlayerId(player.id); setPlayerOpen(false); }}><Check className={`mr-2 h-4 w-4 shrink-0 ${player.id === playerId ? 'opacity-100' : 'opacity-0'}`} /><span className="break-all">{playerLabel(player)}</span></CommandItem>)}</CommandGroup></CommandList></Command></PopoverContent></Popover>
      </div><div className="space-y-2"><Label htmlFor="vip-package">Pacote completo</Label><select id="vip-package" className={selectClass} disabled={busy} value={packageKey} onChange={(event) => { setPackageKey(event.target.value); setMount(''); }}>{Object.entries(VIP_PACKAGES).map(([key, pack]) => <option key={key} value={key}>{pack.name}</option>)}</select></div></div>
      {packageKey === 'ragnarok' && <div><Label htmlFor="vip-mount">Escolha uma única montaria</Label><select id="vip-mount" className={selectClass} value={mount} disabled={busy} onChange={(event) => setMount(event.target.value)}><option value="">Selecione...</option>{VIP_MOUNTS.map((item) => <option key={item.prefab} value={item.prefab}>{item.name}</option>)}</select></div>}
      <ul className="space-y-1 rounded-lg border p-3 text-sm">{preview.map((item) => <li key={item.prefab}>{item.quantity} × {item.name} <span className="text-xs text-muted-foreground">({item.prefab})</span></li>)}</ul><p className="text-xs text-muted-foreground">Lista completa do nível, sem somar níveis anteriores. GlitnirCoin informado pelo administrador; demais códigos da planilha ainda não testados no servidor.</p><Button disabled={busy || !playerId || (packageKey === 'ragnarok' && !mount)} onClick={() => confirmSend()}>{create.isPending ? 'Enviando...' : 'Enviar pacote'}</Button>
    </Card>
    {message && <p role="status" className="rounded-lg border p-3 text-sm">{message}</p>}
    {[playersError, error, create.error, send.error, resolve.error].filter(Boolean).map((entry, index) => <p key={index} role="alert" className="text-sm text-destructive">{entry.message}</p>)}
    <h2 className="text-lg font-semibold">Histórico e entregas pendentes</h2>{isLoading && <p>Carregando...</p>}{!isLoading && !error && !data?.batches?.length && <p className="text-sm text-muted-foreground">Nenhum pacote registrado neste servidor.</p>}
    {data?.batches?.map((batch) => {
      const complete = batch.items.every((item) => delivered(batch.deliveries.find((row) => row.prefab === item.prefab)?.status));
      const blocked = batch.deliveries.some((row) => ['resultado_incerto', 'em_processamento'].includes(row.status));
      return <Card key={batch.id} className="space-y-3 p-5"><div className="flex flex-wrap justify-between gap-3"><div><h3 className="font-semibold">{VIP_PACKAGES[batch.package_key]?.name} · {batch.character_name}</h3><p className="text-xs text-muted-foreground">{batch.steamid} · {new Date(batch.created_at).toLocaleString('pt-BR')} · {batch.created_by}</p></div><Button disabled={busy || complete || blocked} onClick={() => confirmSend(batch)}>{complete ? 'Entregue' : blocked ? 'Aguardando conferência' : 'Enviar pendentes'}</Button></div>
        {batch.items.map((item) => { const row = batch.deliveries.find((entry) => entry.prefab === item.prefab); const uncertain = row && (row.status === 'resultado_incerto' || (row.status === 'em_processamento' && Date.now() - new Date(row.created_at).getTime() > 300000)); return <div key={item.prefab} className="space-y-2 border-t pt-2 text-sm"><div className="flex flex-wrap justify-between gap-2"><span>{item.quantity} × {item.name}</span><span>{labels[row?.status] || 'Pendente'}</span></div>{uncertain && <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={() => decide(batch, row, 'verificada_entregue')}>Conferi: entregue</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => decide(batch, row, 'verificada_nao_entregue')}>Conferi: não entregue</Button></div>}{(row?.response || row?.error) && <details className="text-xs text-muted-foreground"><summary>Resposta do servidor</summary><pre className="whitespace-pre-wrap break-all">{row.response || row.error}</pre></details>}</div>; })}
      </Card>;
    })}
    <AlertDialog open={Boolean(confirmation)} onOpenChange={(open) => { if (!open) setConfirmation(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{confirmation?.title}</AlertDialogTitle><AlertDialogDescription>{confirmation?.description}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={() => { const action = confirmation?.action; setConfirmation(null); action?.(); }}>{confirmation?.actionLabel}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
