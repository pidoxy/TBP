import { events } from '@/lib/chc/server';
import { clientIp, handle } from '@/lib/chc/route';

export default handle('POST', (req, d) => events(d, req.body, clientIp(req)));
