import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePermissions } from '@/lib/PermissionsContext';
import { useAuth } from '@/lib/AuthContext';
import { DEFAULT_DONATION_OPTIONS } from '@/lib/donationOptions';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, isSameMonth, isSameYear, isToday, parseISO, subDays } from 'date-fns';
import {
  Check,
  CheckCircle2,
  ChevronsUpDown,
  Clock3,
  DollarSign,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';

import { base44 } from '@/api/dbClient';
import FinanceGuardRole from '@/components/FinanceGuardRole';
import FinancialPasswordProtection from '@/components/FinancialPasswordProtection';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { VIP_PACKAGES } from '@/lib/vipPackages';
import { isVipDonation, donationPackageKey, donationDetails } from '@/lib/donations';

const localDateTimeNow = () => {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};

const emptyForm = () => ({
  data: localDateTimeNow(),
  player_id: '',
  steamid: '',
  personagem: '',
  valor: '',
  gc: '',
  valorOption: '',
  server: '',
  observacao: '',
  donationType: 'coins',
  packageKey: '',
  legacyPackageName: '',
});

const formatDate = (dateStr) => {
  if (!dateStr) return '-';
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? parseISO(`${dateStr}T12:00:00`)
    : parseISO(dateStr);
  return format(parsed, 'dd/MM/yyyy HH:mm');
};

const toDateTimeLocal = (dateStr) => {
  if (!dateStr) return localDateTimeNow();
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? parseISO(`${dateStr}T12:00:00`)
    : parseISO(dateStr);
  const local = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};

const formatMoney = (value) =>
  Number(value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const playerCharacters = (player) => {
  if (Array.isArray(player?.personagens) && player.personagens.length) return player.personagens.filter(Boolean);
  return player?.nick ? [player.nick] : [];
};

const playerName = (player) => playerCharacters(player).join(', ') || 'Sem personagem';

export default function Financas({ embedded = false }) {
  const { hasPage } = usePermissions();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [playerPickerOpen, setPlayerPickerOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingAutomatic, setEditingAutomatic] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [filterPlayer, setFilterPlayer] = useState('');
  const [filterValor, setFilterValor] = useState('');
  const [filterGc, setFilterGc] = useState('');
  const [filterEnvio, setFilterEnvio] = useState('todos');
  const [filterData, setFilterData] = useState('todos');
  const [filterType, setFilterType] = useState('todos');
  const [filterOrigin, setFilterOrigin] = useState('todos');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const { data: gcTabela = [] } = useQuery({
    queryKey: ['gcTabela', 'global'],
    queryFn: () => base44.entities.GcTabela.filter({ server: 'server_1' }, 'ordem'),
  });

  const gcTabelaDisplay = gcTabela.length
    ? [...gcTabela].sort((a, b) => (a.ordem || 0) - (b.ordem || 0))
    : DEFAULT_DONATION_OPTIONS;

  const { data: players = [], isLoading: playersLoading } = useQuery({
    queryKey: ['players', 'whitelist', 'all'],
    queryFn: async () => (await base44.entities.Player.filter({ na_whitelist: true })).filter((player) => player.server === 'server_1' || player.server === 'server_2'),
  });

  const sortedPlayers = useMemo(
    () => [...new Map(players.map((player) => [player.steamid || player.id, player])).values()]
      .sort((a, b) => playerName(a).localeCompare(playerName(b), 'pt-BR')),
    [players],
  );
  const playerServers = useMemo(() => new Map(players.reduce((groups, player) => {
    if (!player.steamid) return groups;
    if (!groups.has(player.steamid)) groups.set(player.steamid, new Set());
    if (player.server === 'server_1' || player.server === 'server_2') groups.get(player.steamid).add(player.server);
    return groups;
  }, new Map())), [players]);

  const { data: financasRaw = [], isLoading: financesLoading } = useQuery({
    queryKey: ['financas', 'all'],
    queryFn: () => base44.entities.Financa.list(),
  });

  const financas = useMemo(
    () => [...financasRaw].sort((a, b) => {
      const dateA = a.data || a.created_date?.slice(0, 10) || '';
      const dateB = b.data || b.created_date?.slice(0, 10) || '';
      return dateB.localeCompare(dateA);
    }),
    [financasRaw],
  );

  const closeDialog = () => {
    setDialogOpen(false);
    setPlayerPickerOpen(false);
    setEditingId(null);
    setEditingAutomatic(false);
    setForm(emptyForm());
    createMutation.reset();
    updateMutation.reset();
  };

  const donationPayload = ({ valorOption: _valorOption, donationType, packageKey, legacyPackageName, ...data }) => ({
    ...data,
    data: data.data ? new Date(data.data).toISOString() : new Date().toISOString(),
    player_id: data.player_id || null,
    steamid: data.steamid || null,
    personagem: data.personagem || null,
    nick: data.personagem || null,
    server: data.server || null,
    ...donationDetails({ ...data, donationType, packageKey, legacyPackageName }),
  });

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.Financa.create({
      ...donationPayload(data),
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['financas'] });
      closeDialog();
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Financa.update(id, editingAutomatic ? { valor: Number(data.valor), observacao: data.observacao } : donationPayload(data)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['financas'] });
      closeDialog();
    },
  });

  const deliveryMutation = useMutation({
    mutationFn: ({ id, sent }) =>
      base44.entities.Financa.update(id, {
        moeda_enviada: sent,
        moeda_enviada_at: sent ? new Date().toISOString() : null,
      }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['financas'] }); queryClient.invalidateQueries({ queryKey: ['dashboard'] }); },
  });

  const deleteMutation = useMutation({
    mutationFn: (finance) => base44.entities.Financa.delete(finance.id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['financas'] }); queryClient.invalidateQueries({ queryKey: ['dashboard'] }); },
  });

  const selectPlayer = (player) => {
    const serversForSteamId = [...new Set(players
      .filter((item) => item.steamid && item.steamid === player.steamid)
      .map((item) => item.server)
      .filter((item) => item === 'server_1' || item === 'server_2'))];
    setForm((current) => ({
      ...current,
      player_id: serversForSteamId.length === 1 ? player.id : '',
      steamid: player.steamid || '',
      personagem: playerName(player) === 'Sem personagem' ? '' : playerName(player),
      server: serversForSteamId.length === 1 ? serversForSteamId[0] : '',
    }));
    setPlayerPickerOpen(false);
  };

  const selectValue = (value) => {
    if (value === 'custom') {
      setForm((current) => ({ ...current, valorOption: 'custom', valor: '', gc: '' }));
      return;
    }
    const row = gcTabelaDisplay.find((item, index) => String(item.id || index) === value);
    if (row) {
      setForm((current) => ({
        ...current,
        valorOption: value,
        valor: String(row.reais),
        gc: String(row.gc),
      }));
    }
  };

  const openEdit = (finance) => {
    const matchingOptionIndex = gcTabelaDisplay.findIndex(
      (row) => Number(row.reais) === Number(finance.valor) && Number(row.gc) === Number(finance.gc),
    );
    const matchingPlayer = players.find(
      (player) => player.id === finance.player_id || (finance.steamid && player.steamid === finance.steamid),
    );
    setEditingId(finance.id);
    setEditingAutomatic(Boolean(finance.donation_delivery_id));
    setForm({
      data: toDateTimeLocal(finance.data || finance.created_date),
      player_id: matchingPlayer?.id || finance.player_id || '',
      steamid: matchingPlayer?.steamid || finance.steamid || '',
      personagem: matchingPlayer
        ? (playerName(matchingPlayer) === 'Sem personagem' ? '' : playerName(matchingPlayer))
        : finance.personagem || finance.nick || '',
      valor: String(finance.valor ?? ''),
      donationType: isVipDonation(finance) ? (donationPackageKey(finance) ? 'vip' : 'legacy_vip') : 'coins',
      packageKey: donationPackageKey(finance),
      legacyPackageName: finance.nome || 'Pacote VIP anterior',
      gc: String(finance.gc ?? ''),
      observacao: finance.observacao || '',
      server: finance.server || '',
      valorOption:
        matchingOptionIndex >= 0
          ? String(gcTabelaDisplay[matchingOptionIndex].id || matchingOptionIndex)
          : 'custom',
    });
    setDialogOpen(true);
  };

  const total = financas.reduce((sum, finance) => sum + Number(finance.valor || 0), 0);
  const vipFinancas = financas.filter(isVipDonation);
  const vipTotal = vipFinancas.reduce((sum, finance) => sum + Number(finance.valor || 0), 0);
  const pendingDeliveries = financas.filter((finance) => (finance.donation_delivery_id || !isVipDonation(finance)) && !finance.moeda_enviada).length;
  const filtered = financas.filter((finance) => {
    const date = parseISO(finance.data || finance.created_date || new Date().toISOString());
    const identity = `${finance.personagem || finance.nick || ''} ${finance.steamid || ''}`.toLowerCase();
    const matchesPeriod = filterData === 'todos'
      || (filterData === 'hoje' && isToday(date))
      || (filterData === '7_dias' && date >= subDays(new Date(), 7))
      || (filterData === '30_dias' && date >= subDays(new Date(), 30))
      || (filterData === 'mes_atual' && isSameMonth(date, new Date()))
      || (filterData === 'mes_anterior' && isSameMonth(date, subDays(new Date(), new Date().getDate())))
      || (filterData === 'ano_atual' && isSameYear(date, new Date()));
    return (
      (filterType === 'todos' || (filterType === 'vip' ? isVipDonation(finance) : !isVipDonation(finance))) &&
      (filterOrigin === 'todos' || (filterOrigin === 'automatic' ? Boolean(finance.donation_delivery_id) : !finance.donation_delivery_id)) &&
      (!filterPlayer || identity.includes(filterPlayer.toLowerCase())) &&
      (!filterValor || String(finance.valor || '').includes(filterValor)) &&
      (!filterGc || String(finance.gc || '').toLowerCase().includes(filterGc.toLowerCase())) &&
      (filterEnvio === 'todos' || ((finance.donation_delivery_id || !isVipDonation(finance)) && (filterEnvio === 'enviado' ? finance.moeda_enviada : !finance.moeda_enviada))) &&
      matchesPeriod
    );
  });

  const hasFilters = filterPlayer || filterValor || filterGc || filterEnvio !== 'todos' || filterData !== 'todos' || filterType !== 'todos' || filterOrigin !== 'todos';
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);
  const clearFilters = () => {
    setFilterPlayer('');
    setFilterValor('');
    setFilterGc('');
    setFilterEnvio('todos');
    setFilterData('todos');
    setFilterType('todos');
    setFilterOrigin('todos');
    setPage(1);
  };
  useEffect(() => { setPage(1); }, [filterPlayer, filterValor, filterGc, filterEnvio, filterData, filterType, filterOrigin]);
  useEffect(() => { setPage((current) => Math.min(current, totalPages)); }, [totalPages]);

  if (playersLoading || financesLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-primary" />
      </div>
    );
  }

  return (
    <FinancialPasswordProtection module="doacoes">
      <FinanceGuardRole>
        <div className="space-y-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              {!embedded && <h1 className="text-2xl font-bold text-foreground md:text-3xl">Doações</h1>}
              <p className="mt-1 text-sm text-muted-foreground">
                Doações recebidas, origem dos lançamentos e acompanhamento das entregas.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">{hasPage('donation_deliveries') && <Button asChild variant="outline"><Link to="/doacoes">Registrar e entregar doação</Link></Button>}<Button onClick={() => setDialogOpen(true)} className="bg-primary hover:bg-primary/90"><Plus className="mr-2 h-4 w-4" />Doação avulsa</Button></div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-border bg-secondary/40 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Total de doações</p>
              <p className="mt-2 font-mono text-2xl font-bold text-green-400">R$ {formatMoney(total)}</p>
            </div>
            <div className="rounded-xl border border-border bg-secondary/40 p-4"><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Doações normais</p><p className="mt-2 font-mono text-2xl font-bold">R$ {formatMoney(total - vipTotal)}</p><p className="text-xs text-muted-foreground">{financas.length - vipFinancas.length} lançamentos</p></div>
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">Recebido por VIP</p>
              <p className="mt-2 font-mono text-2xl font-bold text-amber-300">R$ {formatMoney(vipTotal)}</p>
            </div>
            <div className="rounded-xl border border-border bg-secondary/40 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Entregas pendentes</p>
              <p className="mt-2 text-2xl font-bold">{pendingDeliveries}</p>
              <p className="text-xs text-muted-foreground">Recebimentos registrados, entrega ainda não concluída</p>
            </div>
          </div>

          <details className="rounded-xl border border-border bg-secondary/40 p-4"><summary className="cursor-pointer text-sm font-semibold">Consultar valores das doações</summary><div className="mt-4 grid gap-6 sm:grid-cols-2"><div>
            <div className="mb-3 flex items-center gap-2">
              <DollarSign className="h-4 w-4 text-primary" />
              <span className="text-sm font-semibold text-foreground">Tabela de Moeda Glitnir</span>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="pb-2 text-left font-medium text-muted-foreground">Valor</th>
                  <th className="pb-2 text-right font-medium text-muted-foreground">Moeda Glitnir</th>
                </tr>
              </thead>
              <tbody>
                {gcTabelaDisplay.map((row, index) => (
                  <tr key={row.id || index} className="border-b border-border/50 last:border-0">
                    <td className="py-1.5 font-mono font-semibold text-green-400">R$ {formatMoney(row.reais)}</td>
                    <td className="py-1.5 text-right font-mono font-semibold text-primary">{row.gc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div><div><p className="mb-3 text-sm font-semibold">Pacotes VIP</p>{Object.values(VIP_PACKAGES).map((pack) => <div key={pack.name} className="flex justify-between border-b border-border/50 py-2 text-sm"><span>{pack.name}</span><span className="font-mono">R$ {formatMoney(pack.price)}</span></div>)}</div></div></details>

          <div className="space-y-3 rounded-xl border border-border bg-secondary/40 p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Search className="h-3.5 w-3.5" /> Filtros
              </span>
              {hasFilters && (
                <Button variant="ghost" size="sm" onClick={clearFilters} className="h-7 gap-1 text-xs text-muted-foreground">
                  <X className="h-3 w-3" /> Limpar
                </Button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              <div className="space-y-1"><Label className="text-xs text-muted-foreground">Origem</Label><Select value={filterOrigin} onValueChange={setFilterOrigin}><SelectTrigger className="h-8 bg-secondary text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todos">Todas as origens</SelectItem><SelectItem value="automatic">Tela Doações</SelectItem><SelectItem value="manual">Cadastro avulso</SelectItem></SelectContent></Select></div>
              <div className="space-y-1"><Label className="text-xs text-muted-foreground">Tipo de doação</Label><Select value={filterType} onValueChange={(value) => { setFilterType(value); setPage(1); }}><SelectTrigger className="h-8 bg-secondary text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todos">Todas as doações</SelectItem><SelectItem value="coins">Moedas Glitnir</SelectItem><SelectItem value="vip">Pacotes VIP</SelectItem></SelectContent></Select></div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Personagem ou Steam ID</Label>
                <Input placeholder="Buscar player..." value={filterPlayer} onChange={(event) => setFilterPlayer(event.target.value)} className="h-8 bg-secondary text-sm" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Valor</Label>
                <Input placeholder="Ex: 50" value={filterValor} onChange={(event) => setFilterValor(event.target.value)} className="h-8 bg-secondary text-sm" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Moeda Glitnir</Label>
                <Input placeholder="Ex: 18" value={filterGc} onChange={(event) => setFilterGc(event.target.value)} className="h-8 bg-secondary text-sm" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Envio</Label>
                <Select value={filterEnvio} onValueChange={setFilterEnvio}>
                  <SelectTrigger className="h-8 bg-secondary text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos</SelectItem>
                    <SelectItem value="enviado">Enviado</SelectItem>
                    <SelectItem value="pendente">Não enviado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Data</Label>
                <Select value={filterData} onValueChange={setFilterData}>
                  <SelectTrigger className="h-8 bg-secondary text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todo o período</SelectItem>
                    <SelectItem value="hoje">Último dia</SelectItem>
                    <SelectItem value="7_dias">Últimos 7 dias</SelectItem>
                    <SelectItem value="30_dias">Últimos 30 dias</SelectItem>
                    <SelectItem value="mes_atual">Mês atual</SelectItem>
                    <SelectItem value="mes_anterior">Último mês</SelectItem>
                    <SelectItem value="ano_atual">Ano atual</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-between gap-2 text-sm text-muted-foreground"><span>{filtered.length} lançamentos encontrados</span><span>Total filtrado: <strong className="text-foreground">R$ {formatMoney(filtered.reduce((sum, row) => sum + Number(row.valor || 0), 0))}</strong></span></div>
          <div className="overflow-x-auto rounded-xl border border-border">
            <Table>
              <TableHeader>
                <TableRow className="bg-secondary/50 hover:bg-secondary/50">
                  <TableHead>Data</TableHead>
                  <TableHead>Personagem</TableHead>
                  <TableHead>Steam ID</TableHead>
                  <TableHead>Doação</TableHead>
                  <TableHead>Origem</TableHead>
                  <TableHead>Observação</TableHead>
                  <TableHead>Servidor</TableHead>
                  <TableHead>Valor</TableHead>
                  <TableHead>Moeda Glitnir</TableHead>
                  <TableHead>Envio</TableHead>
                  <TableHead className="w-20" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {!filtered.length ? (
                  <TableRow><TableCell colSpan={11} className="py-12 text-center text-muted-foreground">Nenhuma doação encontrada</TableCell></TableRow>
                ) : paginated.map((finance) => (
                  <TableRow key={finance.id} className="hover:bg-secondary/30">
                    <TableCell className="text-muted-foreground">{formatDate(finance.data || finance.created_date)}</TableCell>
                    <TableCell className="font-medium text-foreground">{finance.personagem || finance.nick || (!finance.player_id ? <span className="text-yellow-400">Aguardando vínculo</span> : '-')}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{finance.steamid || '-'}</TableCell>
                    <TableCell>{isVipDonation(finance) ? <span className="font-semibold text-amber-300">VIP · {finance.nome || 'Pacote anterior'}</span> : 'Moedas Glitnir'}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{finance.donation_delivery_id ? 'Tela Doações' : finance.vip_delivery_id ? 'VIP anterior' : 'Avulsa'}</TableCell>
                    <TableCell className="max-w-56 truncate text-muted-foreground" title={finance.observacao || ''}>{finance.observacao || '-'}</TableCell>
                    <TableCell>{finance.server === 'server_1' ? <span className="rounded-full border border-blue-500/40 bg-blue-500/15 px-2 py-1 text-xs font-semibold text-blue-300">Server 1</span> : finance.server === 'server_2' ? <span className="rounded-full border border-violet-500/40 bg-violet-500/15 px-2 py-1 text-xs font-semibold text-violet-300">Server 2</span> : <span className="text-muted-foreground">-</span>}</TableCell>
                    <TableCell className="font-mono font-semibold text-green-400">R$ {formatMoney(finance.valor)}</TableCell>
                    <TableCell className="font-mono text-muted-foreground">{finance.gc || '-'}</TableCell>
                    <TableCell>
                      {finance.donation_delivery_id ? <span className={cn('text-xs font-semibold', finance.moeda_enviada ? 'text-green-400' : 'text-amber-300')}>{finance.moeda_enviada ? 'Entregue' : 'Pendente · tela Doações'}</span> : isVipDonation(finance) ? <span className="text-xs text-muted-foreground">Cadastro avulso</span> : <Button
                        type="button"
                        size="sm"
                        variant={finance.moeda_enviada ? 'default' : 'outline'}
                        className={cn('min-w-28 gap-2', finance.moeda_enviada && 'bg-green-600 hover:bg-green-700')}
                        disabled={deliveryMutation.isPending}
                        onClick={() => deliveryMutation.mutate({ id: finance.id, sent: !finance.moeda_enviada })}
                      >
                        {finance.moeda_enviada ? <CheckCircle2 className="h-4 w-4" /> : <Clock3 className="h-4 w-4" />}
                        {finance.moeda_enviada ? 'Enviado' : 'Não enviado'}
                      </Button>}
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" disabled={Boolean(finance.donation_delivery_id) && user?.role !== 'adm_principal'} title="Editar doação" onClick={() => openEdit(finance)}>
                          <Pencil className="h-4 w-4 text-muted-foreground" />
                        </Button>
                        {user?.role === 'adm_principal' && <Button variant="ghost" size="icon" className="h-8 w-8" disabled={deleteMutation.isPending} title="Excluir registro financeiro da doação" aria-label="Excluir registro financeiro da doação" onClick={() => deleteMutation.mutate(finance)}>
                          <Trash2 className="h-4 w-4 text-red-400" />
                        </Button>}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {filtered.length > pageSize && <div className="flex items-center justify-between"><span className="text-sm text-muted-foreground">Página {page} de {totalPages} · {filtered.length} doações</span><div className="flex gap-2"><Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage((current) => current - 1)}>Anterior</Button><Button variant="outline" size="sm" disabled={page === totalPages} onClick={() => setPage((current) => current + 1)}>Próxima</Button></div></div>}
          {deleteMutation.error && <p role="alert" className="text-sm text-destructive">{deleteMutation.error.message}</p>}

          <Dialog open={dialogOpen} onOpenChange={(open) => (open ? setDialogOpen(true) : closeDialog())}>
            <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto border-border bg-card">
              <DialogHeader><DialogTitle>{editingId ? 'Editar doação' : 'Doação avulsa'}</DialogTitle></DialogHeader>
              <p className="text-sm text-muted-foreground">{editingAutomatic ? 'Você pode corrigir o valor recebido e a observação. A entrega registrada continua vinculada ao jogador e aos itens enviados.' : 'Registra apenas o recebimento no Financeiro. Nenhum item será enviado ao jogador.'}</p>
              <div className="space-y-4 py-2">
                {editingAutomatic ? <><div className="space-y-2"><Label>Valor recebido (R$) *</Label><Input type="number" min="0.01" step="0.01" value={form.valor} onChange={(event) => setForm((current) => ({ ...current, valor: event.target.value }))} className="bg-secondary" /></div><div className="space-y-2"><Label>Observação</Label><Input value={form.observacao} onChange={(event) => setForm((current) => ({ ...current, observacao: event.target.value }))} className="bg-secondary" /></div></> : <>
                <div className="space-y-2"><Label>Tipo de doação</Label><Select value={form.donationType} disabled={Boolean(editingId)} onValueChange={(value) => setForm((current) => ({ ...current, donationType: value, packageKey: '', valor: '', gc: '', valorOption: '' }))}><SelectTrigger className="bg-secondary"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="coins">Moedas Glitnir</SelectItem><SelectItem value="vip">Pacote VIP</SelectItem>{form.donationType === 'legacy_vip' && <SelectItem value="legacy_vip">VIP · {form.legacyPackageName}</SelectItem>}</SelectContent></Select></div>
                {form.donationType === 'vip' && <div className="space-y-2"><Label>Pacote VIP *</Label><Select value={form.packageKey} onValueChange={(value) => setForm((current) => ({ ...current, packageKey: value, valor: String(VIP_PACKAGES[value].price), gc: String(VIP_PACKAGES[value].coins) }))}><SelectTrigger className="bg-secondary"><SelectValue placeholder="Selecione o pacote" /></SelectTrigger><SelectContent>{Object.entries(VIP_PACKAGES).map(([key, pack]) => <SelectItem key={key} value={key}>{pack.name} · R$ {formatMoney(pack.price)}</SelectItem>)}</SelectContent></Select></div>}
                {form.donationType !== 'coins' && <div className="space-y-2"><Label>Valor recebido (R$) *</Label><Input type="number" min="0.01" step="0.01" value={form.valor} onChange={(event) => setForm((current) => ({ ...current, valor: event.target.value }))} className="bg-secondary" /><p className="text-xs text-muted-foreground">Doação referente ao pacote VIP. {form.gc ? `${form.gc} moedas já incluídas no pacote. ` : ''}Cadastro avulso: registra o recebimento, sem enviar itens.</p></div>}
                <div className="space-y-2">
                  <Label>Personagem ou Steam ID <span className="font-normal text-muted-foreground">(opcional)</span></Label>
                  <Popover open={playerPickerOpen} onOpenChange={setPlayerPickerOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" role="combobox" className="h-auto min-h-10 w-full justify-between bg-secondary text-left font-normal">
                        <span className={cn('min-w-0 truncate', !form.steamid && 'text-muted-foreground')}>
                          {form.steamid ? `${form.personagem || 'Sem personagem'} — ${form.steamid}` : 'Buscar por personagem ou Steam ID'}
                        </span>
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                      <Command>
                        <CommandInput autoFocus placeholder="Digite para buscar personagem ou Steam ID..." />
                        <CommandList>
                          <CommandEmpty>Nenhum player encontrado na whitelist.</CommandEmpty>
                          <CommandGroup>
                            {sortedPlayers.map((player) => (
                              <CommandItem
                                key={player.id}
                                value={`${playerName(player)} ${player.steamid || ''}`}
                                onSelect={() => selectPlayer(player)}
                              >
                                <Check className={cn('h-4 w-4', form.player_id === player.id ? 'opacity-100' : 'opacity-0')} />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5"><span className="truncate font-medium">{playerName(player)}</span>{[...(playerServers.get(player.steamid) || [])].map((playerServer) => <span key={playerServer} className="shrink-0 rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">{playerServer === 'server_1' ? 'Server 1' : 'Server 2'}</span>)}</div>
                                  <div className="truncate font-mono text-xs text-muted-foreground">{player.steamid}</div>
                                </div>
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>
                <div className="space-y-2"><Label>Observação <span className="font-normal text-muted-foreground">(opcional)</span></Label><Input value={form.observacao} onChange={(event) => setForm((current) => ({ ...current, observacao: event.target.value }))} placeholder="Informações sobre a doação" className="bg-secondary" /></div>
                <div className="space-y-2">
                  <Label>Servidor <span className="font-normal text-muted-foreground">(opcional)</span></Label>
                  <Select value={form.server || 'nao_informado'} onValueChange={(value) => setForm((current) => ({ ...current, server: value === 'nao_informado' ? '' : value }))}>
                    <SelectTrigger className="bg-secondary"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="nao_informado">Não informado</SelectItem><SelectItem value="server_1">Server 1</SelectItem><SelectItem value="server_2">Server 2</SelectItem></SelectContent>
                  </Select>
                </div>
                {form.donationType === 'coins' && <div className="space-y-2">
                  <Label>Valor e Moeda Glitnir *</Label>
                  <Select value={form.valorOption} onValueChange={selectValue}>
                    <SelectTrigger className="bg-secondary"><SelectValue placeholder="Selecione um valor" /></SelectTrigger>
                    <SelectContent>
                      {gcTabelaDisplay.map((row, index) => (
                        <SelectItem key={row.id || index} value={String(row.id || index)}>
                          R$ {formatMoney(row.reais)} — {row.gc} Moeda Glitnir
                        </SelectItem>
                      ))}
                      <SelectItem value="custom">Valor personalizado</SelectItem>
                    </SelectContent>
                  </Select>
                </div>}
                {form.donationType === 'coins' && form.valorOption === 'custom' && (
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Valor (R$) *</Label>
                      <Input type="number" min="0" step="0.01" value={form.valor} onChange={(event) => setForm({ ...form, valor: event.target.value })} className="bg-secondary" />
                    </div>
                    <div className="space-y-2">
                      <Label>Moeda Glitnir *</Label>
                      <Input type="number" min="0" step="1" value={form.gc} onChange={(event) => setForm({ ...form, gc: event.target.value })} className="bg-secondary" />
                    </div>
                  </div>
                )}
                {form.donationType === 'coins' && form.valorOption && form.valorOption !== 'custom' && (
                  <div className="grid grid-cols-2 gap-4 rounded-lg border border-border bg-secondary/40 p-3 text-sm">
                    <div><span className="text-muted-foreground">Valor</span><div className="font-mono font-semibold text-green-400">R$ {formatMoney(form.valor)}</div></div>
                    <div><span className="text-muted-foreground">Moeda Glitnir</span><div className="font-mono font-semibold text-primary">{form.gc}</div></div>
                  </div>
                )}
              </>}
              </div>
              {(createMutation.error || updateMutation.error) && <p role="alert" className="text-sm text-destructive">{(createMutation.error || updateMutation.error).message}</p>}
              <DialogFooter>
                <Button variant="outline" onClick={closeDialog}>Cancelar</Button>
                <Button
                  onClick={() => editingId ? updateMutation.mutate({ id: editingId, data: form }) : createMutation.mutate(form)}
                  disabled={!Number.isFinite(Number(form.valor)) || Number(form.valor) <= 0 || (form.donationType === 'coins' && (form.gc === '' || !Number.isInteger(Number(form.gc)) || Number(form.gc) < 0)) || (form.donationType === 'vip' && !form.packageKey) || createMutation.isPending || updateMutation.isPending}
                  className="bg-primary hover:bg-primary/90"
                >
                  Salvar
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </FinanceGuardRole>
    </FinancialPasswordProtection>
  );
}
