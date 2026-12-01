// Hafta içi her sabah 09:12 (İstanbul) agent'ı çalıştırır. Kuyruk uzunsa kalanını sayfadaki
// "Agent'ı çalıştır" düğmesi ya da bir sonraki zamanlanmış çalışma tamamlar.
import { adim } from '../../lib/agent.mjs';
export default async () => { await adim(25000); };
export const config = { schedule: '12 6 * * 1-5' };
