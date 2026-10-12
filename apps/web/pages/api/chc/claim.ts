import { claim } from '@/lib/chc/server';
import { clientIp, handle } from '@/lib/chc/route';

export default handle('POST', (req, d) => claim(d, req.body, clientIp(req)));
