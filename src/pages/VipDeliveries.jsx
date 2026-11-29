import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { base44, supabase } from '@/api/dbClient';
import { SERVERS, useServer } from '@/lib/ServerContext';
import { VIP_PACKAGES, VIP_MOUNTS, vipItems, replacementItems } from '@/lib/vipPackages';
import { Button } from '@/components/ui/button';
import { Check, ChevronsUpDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem } from '@/components/ui/command';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '@/components/ui/alert-dialog';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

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
  const [donationType, setDonationType] = useState('coins');
  const [gcOption, setGcOption] = useState('');
  const [replacementSource, setReplacementSource] = useState('');
  const [replacementConfirmed, setReplacementConfirmed] = useState(false);
  const [operationKey, setOperationKey] = useState(() => crypto.randomUUID());
  const [message, setMessage] = useState('');
  const { data: players = [], error: playersError } = useQuery({ queryKey: ['players', server], queryFn: () => base44.entities.Player.filter({ server }) });
  const { data, error, isLoading } = useQuery({ queryKey: ['vip-deliveries', server], queryFn: () => api({ action: 'list', server }), refetchInterval: 15000 });
  const { data: optionData, error: optionsError } = useQuery({ queryKey: ['donation-options'], queryFn: () => api({ action: 'options', server }) });
  const options = optionData?.options || [];
  const selectedOption = options.find((option) => option.id === gcOption);
  const money = (value) => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const refresh = () => { client.invalidateQueries({ queryKey: ['financas'] }); client.invalidateQueries({ queryKey: ['dashboard'] }); client.invalidateQueries({ queryKey: ['vip-deliveries', server] }); client.invalidateQueries({ queryKey: ['item-deliveries', server] }); };
  const send = useMutation({ mutationFn: async (batch) => {
    for (const item of batch.items) {
      const prior = batch.deliveries.find((row) => row.prefab === item.prefab);
      if (delivered(prior?.status)) continue;
      setMessage(`Enviando ${item.name} para ${batch.character_name}...`);
      await api({ action: 'send', server: batch.server, batchId: batch.id, prefab: item.prefab });
      refresh();
    }
  }, onSuccess: () => setMessage('Entrega concluída pelo correio do jogo.'), onError: () => setMessage('Entrega interrompida. Confira o histórico para retomar.'), onSettled: refresh });
  const create = useMutation({ mutationFn: async () => {
    const { batch } = await api(donationType === 'replacement' ? { action: 'replacement-create', server, playerId, packageKey, sourceId: replacementSource || null, operationKey } : { action: 'create', server, playerId, packageKey: donationType === 'coins' ? 'coins' : packageKey, gcOption, mount: donationType === 'vip' && packageKey === 'ragnarok' ? mount : null, operationKey });
    setOperationKey(crypto.randomUUID());
    setPlayerId('');
    await send.mutateAsync(batch);
  }, onSettled: refresh });
  const resolve = useMutation({ mutationFn: (body) => api({ action: 'resolve', ...body }), onSettled: refresh });
  const busy = create.isPending || send.isPending || resolve.isPending;
  const preview = donationType === 'replacement' ? replacementItems(packageKey) : donationType === 'coins' ? (selectedOption ? [{ prefab: 'GlitnirCoin', name: 'Moedas Glitnir', quantity: selectedOption.gc }] : []) : packageKey === 'ragnarok' && !mount ? [...vipItems('ragnarok', VIP_MOUNTS[0].prefab).filter((item) => !item.prefab.startsWith('Ring_')), { prefab: 'ring', name: 'Um anel à escolha (selecione abaixo)', quantity: 1 }] : vipItems(packageKey, packageKey === 'ragnarok' ? mount : null);
  const selectedPlayer = players.find((player) => player.id === playerId);
  const playerLabel = (player) => `${player.personagens?.filter(Boolean)?.join(', ') || player.nick || 'Sem nome'} · ${player.steamid}`;
  const confirmSend = (batch) => {
    const player = batch || players.find((entry) => entry.id === playerId);
    if (!player || busy) return;
    const name = batch?.character_name || player.personagens?.filter(Boolean)?.join(', ') || player.nick || player.steamid;
    const replacement = batch ? Boolean(batch.replacement_of || batch.replacement_manual) : donationType === 'replacement';
    const normal = batch ? batch.package_key === 'coins' : donationType === 'coins';
    const pack = normal ? 'doação de moedas' : VIP_PACKAGES[batch?.package_key || packageKey].name;
    const amount = batch ? batch.amount : replacement ? null : normal ? selectedOption?.reais : VIP_PACKAGES[packageKey].price;
    const targetServer = SERVERS.find((entry) => entry.value === (batch?.server || server))?.label;
    setConfirmation({ title: replacement ? 'Confirmar reposição' : 'Confirmar doação', description: `${batch ? 'Retomar a entrega de' : replacement ? 'Enviar reposição dos materiais de' : 'Registrar no Financeiro e entregar'} ${pack}${amount != null ? ` (${money(amount)})` : ''} para ${name} (${player.steamid}) no ${targetServer}?${replacement ? ' A reposição não gera nova doação no Financeiro.' : ''}`, actionLabel: 'Confirmar envio', action: () => {
      setMessage('');
      if (batch) send.mutate(batch); else create.mutate();
    } });
  };
  const decide = (batch, row, resolution) => {
    setConfirmation({ title: 'Confirmar conferência no jogo', description: `Você conferiu no jogo que ${row.friendly_name} ${resolution === 'verificada_entregue' ? 'foi entregue' : 'não foi entregue'} para ${batch.character_name}?`, actionLabel: 'Confirmar conferência', action: () => resolve.mutate({ server: batch.server, batchId: batch.id, prefab: row.prefab, resolution }) });
  };
  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-2xl font-bold">Doações</h1><p className="mt-1 text-sm text-muted-foreground">Doações normais e VIP com registro automático no Financeiro.</p></div><div><Label htmlFor="vip-server">Servidor</Label><select id="vip-server" className={selectClass} disabled={busy} value={server} onChange={(event) => { setServer(event.target.value); setPlayerId(''); setReplacementSource(''); setReplacementConfirmed(false); setMessage(''); }}>{SERVERS.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}</select></div></div>
    <Tabs value={donationType} onValueChange={(value) => { setDonationType(value); setMessage(''); setReplacementSource(''); setReplacementConfirmed(false); if (value === 'replacement') setPackageKey('asgard'); }}><TabsList className="grid h-auto w-full grid-cols-1 gap-1 p-1 sm:w-fit sm:grid-cols-3"><TabsTrigger className="min-h-10 px-4" value="coins" disabled={busy}>Doações normais</TabsTrigger><TabsTrigger className="min-h-10 px-4" value="vip" disabled={busy}>Doações VIP</TabsTrigger><TabsTrigger className="min-h-10 px-4" value="replacement" disabled={busy}>Reposição VIP</TabsTrigger></TabsList></Tabs>
    {donationType === 'replacement' && <Card className="space-y-2 p-5"><Label htmlFor="history-replacement">Selecionar entrega do histórico</Label><select id="history-replacement" className={selectClass} value={replacementSource} disabled={busy || isLoading} onChange={(event) => { const source = data?.batches?.find((entry) => entry.id === event.target.value); setReplacementSource(event.target.value); setPlayerId(source?.player_id || ''); setReplacementConfirmed(false); if (source) setPackageKey(source.package_key); }}><option value="">Selecione uma entrega ou informe manualmente abaixo</option>{data?.batches?.filter((entry) => entry.player_id && players.some((player) => player.id === entry.player_id && player.steamid === entry.steamid) && !entry.replacement_of && !entry.replacement_manual && entry.items.some((item) => ['PT_PackedPortal_portal_wood', 'PT_PackedShip_Karve'].includes(item.prefab))).map((entry) => <option key={entry.id} value={entry.id}>{entry.character_name} · {entry.steamid} · {VIP_PACKAGES[entry.package_key]?.name} · {new Date(entry.created_at).toLocaleString('pt-BR')}</option>)}</select><p className="text-xs text-muted-foreground">Ao selecionar uma entrega, jogador e pacote são preenchidos automaticamente.</p></Card>}
    <Card className="space-y-4 p-5"><h2 className="font-semibold">Nova doação</h2><div className="grid gap-4 sm:grid-cols-2"><div className="min-w-0 space-y-2"><Label htmlFor="vip-player">Jogador</Label>
      <Popover open={playerOpen} onOpenChange={setPlayerOpen}><PopoverTrigger asChild><Button id="vip-player" variant="outline" role="combobox" aria-expanded={playerOpen} aria-controls="vip-player-list" disabled={busy} className="w-full justify-between font-normal"><span className="truncate">{selectedPlayer ? playerLabel(selectedPlayer) : 'Buscar e selecionar jogador...'}</span><ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" /></Button></PopoverTrigger><PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0"><Command><CommandInput placeholder="Nome, personagem ou Steam ID" aria-label="Buscar jogador" /><CommandList id="vip-player-list"><CommandEmpty>Nenhum jogador encontrado.</CommandEmpty><CommandGroup>{players.map((player) => <CommandItem key={player.id} value={`${player.id} ${player.nick || ''} ${player.personagens?.filter(Boolean)?.join(' ') || ''} ${player.steamid}`} onSelect={() => { setPlayerId(player.id); setReplacementSource(''); setReplacementConfirmed(false); setPlayerOpen(false); }}><Check className={`mr-2 h-4 w-4 shrink-0 ${player.id === playerId ? 'opacity-100' : 'opacity-0'}`} /><span className="break-all">{playerLabel(player)}</span></CommandItem>)}</CommandGroup></CommandList></Command></PopoverContent></Popover>
      </div><div className="space-y-2">{donationType === 'coins' ? <><Label htmlFor="donation-option">Opção da tabela de doações</Label><select id="donation-option" className={selectClass} disabled={busy} value={gcOption} onChange={(event) => setGcOption(event.target.value)}><option value="">Selecione...</option>{options.map((option) => <option key={option.id} value={option.id}>{money(option.reais)} · {option.gc} GlitnirCoin</option>)}</select></> : <><Label htmlFor="vip-package">Pacote completo</Label><select id="vip-package" className={selectClass} disabled={busy} value={packageKey} onChange={(event) => { setPackageKey(event.target.value); setMount(''); setReplacementSource(''); setReplacementConfirmed(false); }}>{Object.entries(VIP_PACKAGES).filter(([key]) => donationType !== 'replacement' || key !== 'midgard').map(([key, pack]) => <option key={key} value={key}>{pack.name}{donationType === 'vip' ? ` · ${money(pack.price)}` : ''}</option>)}</select></>}</div></div>
      {donationType === 'vip' && packageKey === 'ragnarok' && <div><Label htmlFor="vip-mount">Escolha uma única montaria</Label><select id="vip-mount" className={selectClass} value={mount} disabled={busy} onChange={(event) => setMount(event.target.value)}><option value="">Selecione...</option>{VIP_MOUNTS.map((item) => <option key={item.prefab} value={item.prefab}>{item.name}</option>)}</select></div>}
      {donationType === 'replacement' && <div className="space-y-2"><Label htmlFor="replacement-source">Entrega original</Label><select id="replacement-source" className={selectClass} disabled={busy || !selectedPlayer} value={replacementSource} onChange={(event) => { const source = data?.batches?.find((entry) => entry.id === event.target.value); setReplacementSource(event.target.value); setReplacementConfirmed(false); if (source) setPackageKey(source.package_key); }}><option value="">Manual: pacote entregue fora do sistema</option>{data?.batches?.filter((entry) => entry.steamid === selectedPlayer?.steamid && !entry.replacement_of && !entry.replacement_manual && entry.items.some((item) => ['PT_PackedPortal_portal_wood', 'PT_PackedShip_Karve'].includes(item.prefab))).map((entry) => <option key={entry.id} value={entry.id}>{VIP_PACKAGES[entry.package_key]?.name} · {new Date(entry.created_at).toLocaleString('pt-BR')}</option>)}</select><p className="text-xs text-muted-foreground">Selecione a entrega anterior ou use a opção manual após conferir o pacote recebido. É permitida uma reposição por jogador e servidor.</p></div>}
      <ul className="space-y-1 rounded-lg border p-3 text-sm">{preview.map((item) => <li key={item.prefab}>{item.quantity} × {item.name} <span className="text-xs text-muted-foreground">({item.prefab})</span></li>)}</ul><p className="text-xs text-muted-foreground">{donationType === 'replacement' ? 'Reposição dos materiais do portal e, quando aplicável, do Karve. Nenhuma doação será cadastrada no Financeiro.' : 'O valor selecionado será registrado automaticamente no Financeiro. VIPs incluem a lista completa do nível, sem acumular níveis anteriores.'}</p>{donationType === 'replacement' && <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={replacementConfirmed} onChange={(event) => setReplacementConfirmed(event.target.checked)} disabled={busy} />Confirmei que este jogador recebeu o pacote selecionado com itens embalados.</label>}<Button disabled={busy || !playerId || (donationType === 'coins' ? !selectedOption : donationType === 'replacement' ? !replacementConfirmed : packageKey === 'ragnarok' && !mount)} onClick={() => confirmSend()}>{create.isPending ? 'Enviando...' : donationType === 'replacement' ? 'Confirmar e enviar reposição' : 'Confirmar e enviar doação'}</Button>
    </Card>
    {message && <p role="status" className="rounded-lg border p-3 text-sm">{message}</p>}
    {[playersError, optionsError, error, create.error, send.error, resolve.error].filter(Boolean).map((entry, index) => <p key={index} role="alert" className="text-sm text-destructive">{entry.message}</p>)}
    <h2 className="text-lg font-semibold">Histórico e entregas pendentes</h2>{isLoading && <p>Carregando...</p>}{!isLoading && !error && !data?.batches?.length && <p className="text-sm text-muted-foreground">Nenhuma doação registrada neste servidor.</p>}
    {data?.batches?.filter((batch) => donationType === 'replacement' ? (batch.replacement_of || batch.replacement_manual) : donationType === 'coins' ? batch.package_key === 'coins' : batch.package_key !== 'coins' && !batch.replacement_of && !batch.replacement_manual).map((batch) => {
      const complete = batch.items.every((item) => delivered(batch.deliveries.find((row) => row.prefab === item.prefab)?.status));
      const blocked = batch.deliveries.some((row) => ['resultado_incerto', 'em_processamento'].includes(row.status));
      const deliveredCount = batch.items.filter((item) => delivered(batch.deliveries.find((row) => row.prefab === item.prefab)?.status)).length;
      return <Card key={batch.id} className="space-y-3 p-5"><div className="flex flex-wrap justify-between gap-3"><div><h3 className="font-semibold">{batch.replacement_of || batch.replacement_manual ? 'Reposição · ' : ''}{batch.package_key === 'coins' ? 'Moedas Glitnir' : VIP_PACKAGES[batch.package_key]?.name} · {batch.character_name}</h3><p className="text-xs text-muted-foreground">{batch.steamid}{batch.amount != null ? ` · ${money(batch.amount)}` : ''} · {new Date(batch.created_at).toLocaleString('pt-BR')} · {batch.created_by}</p></div><Button disabled={busy || complete || blocked} onClick={() => confirmSend(batch)}>{complete ? 'Entregue' : blocked ? 'Aguardando conferência' : 'Enviar pendentes'}</Button></div>
        <details className="group"><summary className="cursor-pointer rounded-md py-1 text-sm font-medium text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">Detalhes dos itens · {deliveredCount}/{batch.items.length} entregues{blocked ? ' · confira os itens pendentes' : ''}</summary><div className="mt-3 space-y-3">{batch.items.map((item) => { const row = batch.deliveries.find((entry) => entry.prefab === item.prefab); const uncertain = row && (row.status === 'resultado_incerto' || (row.status === 'em_processamento' && Date.now() - new Date(row.created_at).getTime() > 300000)); return <div key={item.prefab} className="space-y-2 border-t pt-2 text-sm"><div className="flex flex-wrap justify-between gap-2"><span>{item.quantity} × {item.name}</span><span>{labels[row?.status] || 'Pendente'}</span></div>{uncertain && <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={() => decide(batch, row, 'verificada_entregue')}>Conferi: entregue</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => decide(batch, row, 'verificada_nao_entregue')}>Conferi: não entregue</Button></div>}{(row?.response || row?.error) && <details className="text-xs text-muted-foreground"><summary>Resposta do servidor</summary><pre className="whitespace-pre-wrap break-all">{row.response || row.error}</pre></details>}</div>; })}</div></details>
      </Card>;
    })}
    <AlertDialog open={Boolean(confirmation)} onOpenChange={(open) => { if (!open) setConfirmation(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{confirmation?.title}</AlertDialogTitle><AlertDialogDescription>{confirmation?.description}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={() => { const action = confirmation?.action; setConfirmation(null); action?.(); }}>{confirmation?.actionLabel}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
