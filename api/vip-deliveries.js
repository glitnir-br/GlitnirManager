import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { vipItems, replacementItems } from '../src/lib/vipPackages.js';
import { executeDelivery } from '../src/lib/delivery-result.js';
import { executeRcon } from './rcon.js';
import { DEFAULT_DONATION_OPTIONS } from '../src/lib/donationOptions.js';

const uuid = (value) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
export default async function handler(req, res) {
  const send = (status, body) => res.status(status).json(body);
  if (req.method !== 'POST') return send(405, { error: 'Método não permitido.' });
  try {
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) throw fail('Autenticação necessária.', 401);
    const admin = createClient(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
    const { data: auth, error: authError } = await admin.auth.getUser(token);
    if (authError || !auth.user?.email) throw fail('Sessão inválida.', 401);
    const email = auth.user.email;
    const { data: profile, error: profileError } = await admin.from('user_profiles').select('role,status').eq('email', email).maybeSingle();
    if (profileError) throw profileError;
    if (!profile || !['ativo', 'aprovado'].includes(profile.status)) throw fail('Usuário sem acesso ativo.', 403);
    const { data: permissions, error: permissionError } = await admin.from('role_permissions').select('page_key,allowed').eq('role_key', profile.role);
    if (permissionError) throw permissionError;
    if (!(profile.role === 'adm_principal' || (permissions?.length ? permissions.some((entry) => entry.page_key === 'donation_deliveries' && entry.allowed) : profile.role === 'administrador'))) throw fail('Seu cargo não possui permissão para doações.', 403);
    const body = req.body || {};
    const { server, action } = body;
    if (!['server_1', 'server_2'].includes(server)) throw fail('Servidor inválido.');
    if (action === 'options') {
      const { data, error } = await admin.from('gc_tabelas').select('id,reais,gc,ordem').eq('server', 'server_1').order('ordem');
      if (error) throw error;
      return send(200, { options: data.length ? data : DEFAULT_DONATION_OPTIONS });
    }
    if (action === 'list') {
      const { data, error } = await admin.from('vip_package_deliveries').select('*, deliveries:player_item_deliveries(*)').eq('server', server).order('created_at', { ascending: false });
      if (error) throw error;
      return send(200, { batches: data });
    }
    if (action === 'replacement-create') {
      if (!uuid(body.operationKey) || !uuid(body.playerId) || (body.sourceId && !uuid(body.sourceId))) throw fail('Jogador ou entrega inválida.');
      let items;
      try { items = replacementItems(body.packageKey); } catch (error) { throw fail(error.message); }
      const { data: id, error } = await admin.rpc('create_vip_replacement', { p_id: body.operationKey, p_server: server, p_player_id: body.playerId, p_source: body.sourceId || null, p_package: body.packageKey, p_items: items, p_actor: email });
      if (error?.code === '23505') throw fail('Já existe uma reposição para este jogador neste servidor. Confira o histórico.', 409);
      if (error?.code === 'P0001') throw fail(error.message);
      if (error) throw error;
      const { data: batch, error: readError } = await admin.from('vip_package_deliveries').select('*, deliveries:player_item_deliveries(*)').eq('id', id).eq('server', server).single();
      if (readError) throw readError;
      return send(200, { batch });
    }
    if (action === 'create') {
      if (!uuid(body.operationKey) || !uuid(body.playerId)) throw fail('Jogador ou identificação inválida.');
      let items;
      if (body.packageKey === 'coins') {
        if (body.mount || typeof body.gcOption !== 'string') throw fail('Selecione uma opção da tabela de doações.');
        items = [];
      } else {
        try { items = vipItems(body.packageKey, body.mount); } catch (error) { throw fail(error.message); }
      }
      const { data: id, error } = await admin.rpc('create_donation_delivery', { p_id: body.operationKey, p_player_id: body.playerId, p_server: server, p_package_key: body.packageKey, p_mount: body.mount || null, p_gc_option: body.gcOption || null, p_items: items, p_actor: email });
      if (error?.code === 'P0001') throw fail(error.message);
      if (error) throw error;
      const { data: batch, error: readError } = await admin.from('vip_package_deliveries').select('*, deliveries:player_item_deliveries(*)').eq('id', id).eq('server', server).single();
      if (readError) throw readError;
      return send(200, { batch });
    }
    if (!['send', 'resolve'].includes(action) || !uuid(body.batchId)) throw fail('Ação ou entrega inválida.');
    const { data: batch, error: batchError } = await admin.from('vip_package_deliveries').select('*').eq('id', body.batchId).eq('server', server).maybeSingle();
    if (batchError) throw batchError;
    if (!batch) throw fail('Entrega não encontrada.', 404);
    const item = batch.items.find((entry) => entry.prefab === body.prefab);
    if (!item) throw fail('Item não pertence ao pacote.');
    const { data: previous, error: previousError } = await admin.from('player_item_deliveries').select('*').eq('vip_delivery_id', batch.id).eq('prefab', item.prefab).maybeSingle();
    if (previousError) throw previousError;
    if (action === 'resolve') {
      if (!['verificada_entregue', 'verificada_nao_entregue'].includes(body.resolution)) throw fail('Conferência inválida.');
      const cutoff = new Date(Date.now() - 300000).toISOString();
      const { data, error } = await admin.from('player_item_deliveries').update({ status: body.resolution, completed_at: new Date().toISOString() }).eq('id', previous?.id || batch.id).eq('vip_delivery_id', batch.id).or(`status.eq.resultado_incerto,and(status.eq.em_processamento,created_at.lt.${cutoff})`).select().maybeSingle();
      if (error) throw error;
      if (!data) throw fail('Envio já conferido ou ainda em processamento.', 409);
      const { error: auditError } = await admin.from('security_logs').insert({ action: 'vip_delivery_resolved', user_email: email, performed_by: email, details: JSON.stringify({ batchId: batch.id, prefab: item.prefab, resolution: body.resolution }), timestamp: new Date().toISOString() });
      if (auditError) throw auditError;
      return send(200, { delivery: data });
    }
    if (previous && ['entregue', 'verificada_entregue'].includes(previous.status)) return send(200, { delivery: previous });
    const command = `consoleCommand mpmail send ${batch.steamid} ${item.prefab} ${item.quantity}`;
    let delivery;
    if (previous) {
      if (!['falhou', 'verificada_nao_entregue'].includes(previous.status)) throw fail('Confira o resultado no jogo antes de tentar novamente.', 409);
      const { data, error } = await admin.from('player_item_deliveries').update({ status: 'em_processamento', response: null, error: null, completed_at: null, created_at: new Date().toISOString() }).eq('id', previous.id).eq('status', previous.status).select().maybeSingle();
      if (error) throw error;
      if (!data) throw fail('Este item já está em processamento.', 409);
      delivery = data;
    } else {
      const { data, error } = await admin.from('player_item_deliveries').insert({ operation_key: randomUUID(), vip_delivery_id: batch.id, player_id: batch.player_id, steamid: batch.steamid, character_name: batch.character_name, server, friendly_name: item.name, prefab: item.prefab, quantity: item.quantity, quality: null, status: 'em_processamento', command, created_by: email }).select().single();
      if (error?.code === '23505') throw fail('Já existe um envio deste item em andamento ou aguardando conferência.', 409);
      if (error) throw error;
      delivery = data;
    }
    const result = await executeDelivery({ execute: executeRcon, server, command, persist: async (changes) => {
      const { data, error } = await admin.from('player_item_deliveries').update({ ...changes, completed_at: new Date().toISOString() }).eq('id', delivery.id).select().single();
      if (error) throw error;
      return data;
    } });
    return send(result.status === 'entregue' ? 200 : 409, { delivery: result.delivery, error: result.status === 'entregue' ? undefined : 'Envio interrompido. Confira o resultado no histórico antes de continuar.' });
  } catch (error) { return send(error.status || 500, { error: error.message || 'Falha na entrega VIP.' }); }
}
