const item = (prefab, name, quantity = 1) => ({ prefab, name, quantity });
const tools = [item('RF_EternalCultivator', 'Cultivador Eterno'), item('RF_EternalHoe', 'Enxada Eterna'), item('RF_EternalScythe', 'Foice Eterna')];
const asgard = [...tools, item('RF_GoldenHammer', 'Martelo Dourado'), item('PT_PackedPortal_portal_wood', 'Portal Embalado')];
const valhalla = [...asgard, item('RF_ChestSeal', 'Selo do Baú'), item('PT_PackedShip_Karve', 'Karve Embalado')];
export const VIP_PACKAGES = { midgard: { name: 'MIDGARD', price: 19.90, coins: 3, items: tools }, asgard: { name: 'ASGARD', price: 39.90, coins: 6, items: asgard }, valhalla: { name: 'VALHALLA', price: 59.90, coins: 10, items: valhalla }, ragnarok: { name: 'RAGNAROK', price: 100, coins: 15, items: valhalla } };
export const VIP_MOUNTS = [item('Ring_Glitnir_Boar', 'Anel de montaria: Javali'), item('Ring_Glitnir_Fenris', 'Anel de montaria: Fenris'), item('Ring_Glitnir_Lox2', 'Anel de montaria: Lox de Gelo')];
export function vipItems(packageKey, mount) {
  if (!Object.hasOwn(VIP_PACKAGES, packageKey)) throw new Error('Pacote VIP inválido.');
  const pack = VIP_PACKAGES[packageKey];
  const ring = VIP_MOUNTS.find((entry) => entry.prefab === mount);
  if (packageKey === 'ragnarok' && !ring) throw new Error('Escolha uma única montaria para Ragnarok.');
  if (packageKey !== 'ragnarok' && mount) throw new Error('Este pacote não inclui montaria.');
  return [...pack.items, ...(packageKey === 'ragnarok' ? [ring] : []), item('GlitnirCoin', 'Moedas Glitnir', pack.coins)].map((entry) => ({ ...entry }));
}
