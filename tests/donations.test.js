import test from 'node:test';
import assert from 'node:assert/strict';
import { donationDetails, donationPackageKey, isVipDonation } from '../src/lib/donations.js';

test('doações VIP registram valor recebido e moedas finais sem disparar entrega', () => {
  for (const [packageKey, coins] of [['midgard', 3], ['asgard', 6], ['valhalla', 10], ['ragnarok', 15]]) {
    const payload = donationDetails({ donationType: 'vip', packageKey, valor: '79.90', gc: '999' });
    assert.equal(payload.valor, 79.90);
    assert.equal(payload.gc, String(coins));
    assert.equal(payload.categoria, 'VIP');
    assert.equal(isVipDonation(payload), true);
    assert.equal(donationPackageKey(payload), packageKey);
    assert.equal(payload.vip_delivery_id, undefined);
  }
});
test('doação de moedas permite valor personalizado e zero moedas', () => {
  assert.deepEqual(donationDetails({ donationType: 'coins', valor: 50, gc: 0 }), { valor: 50, gc: '0', categoria: 'Doação', tipo: 'Entrada', nome: 'Doação de moedas' });
  assert.equal(isVipDonation({ tipo: 'Entrada' }), false);
});
test('doações VIP antigas preservam classificação e pacote na edição', () => {
  for (const record of [{ vip_delivery_id: 'id' }, { categoria: 'VIP' }, { tipo: 'VIP' }]) assert.equal(isVipDonation(record), true);
  const payload = donationDetails({ donationType: 'legacy_vip', legacyPackageName: 'Pacote anterior', valor: 100, gc: 8 });
  assert.equal(payload.nome, 'Pacote anterior');
  assert.equal(payload.gc, '8');
});
test('doação rejeita valor inválido, pacote ausente e moedas inválidas', () => {
  for (const valor of [0, -1, 'abc', Infinity]) assert.throws(() => donationDetails({ donationType: 'vip', packageKey: 'midgard', valor }));
  assert.throws(() => donationDetails({ donationType: 'vip', packageKey: '', valor: 50 }));
  for (const gc of ['', -1, 1.5, 'abc']) assert.throws(() => donationDetails({ donationType: 'coins', valor: 50, gc }));
});
