import { session } from '@/lib/chc/server';
import { clientIp, handle } from '@/lib/chc/route';

export default handle('POST', (req, d) => session(d, req.body, clientIp(req)));
