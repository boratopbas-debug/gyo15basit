// GET /api/durum → karar hafızası, agent günlüğü, agent'ın yeni rapor ve piyasa katmanları, agent durumu
import { hafizaOku, gunlukOku, guncelOku, piyasaOku, oku, json } from '../../lib/store.mjs';
export default async () => {
  const [hafiza, gunluk, guncel, piyasa, agent] = await Promise.all([hafizaOku(), gunlukOku(), guncelOku(), piyasaOku(), oku('agent-durum', { calisiyor: false })]);
  const { kuyruk, islenmis, ...a } = agent;
  return json({ hafiza, gunluk: gunluk.slice(0, 300), guncel, piyasa, agent: { ...a, kalan: kuyruk?.length || 0 } });
};
