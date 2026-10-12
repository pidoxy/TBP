import { stats } from '@/lib/chc/server';
import { clientIp, handle } from '@/lib/chc/route';

export default handle('GET', (req, d) => stats(d, clientIp(req)));
