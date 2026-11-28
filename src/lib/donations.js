import { VIP_PACKAGES } from './vipPackages.js';

export const isVipDonation = (donation) => Boolean(donation.vip_delivery_id || donation.categoria === 'VIP' || donation.tipo === 'VIP');
export const donationPackageKey = (donation) => Object.keys(VIP_PACKAGES).find((key) => VIP_PACKAGES[key].name === String(donation.nome || '').toUpperCase()) || '';
export function donationDetails(form) {
  const value = Number(form.valor);
  if (!Number.isFinite(value) || value <= 0) throw new Error('Informe um valor recebido maior que zero.');
  if (form.donationType === 'vip') {
    if (!Object.hasOwn(VIP_PACKAGES, form.packageKey)) throw new Error('Selecione o pacote VIP.');
    const pack = VIP_PACKAGES[form.packageKey];
    return { categoria: 'VIP', tipo: 'VIP', nome: pack.name, gc: String(pack.coins), valor: value };
  }
  if (form.donationType === 'legacy_vip') return { categoria: 'VIP', tipo: 'VIP', nome: form.legacyPackageName, gc: String(form.gc ?? ''), valor: value };
  const coins = Number(form.gc);
  if (form.gc === '' || !Number.isInteger(coins) || coins < 0) throw new Error('Informe uma quantidade válida de moedas.');
  return { categoria: 'Doação', tipo: 'Entrada', nome: 'Doação de moedas', gc: String(coins), valor: value };
}
