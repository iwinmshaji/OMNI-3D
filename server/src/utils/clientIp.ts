import type { Request } from 'express';

/** Netlify passes the real client IP in a header; locally Express's req.ip is used. */
export const clientIp = (req: Request) =>
  (req.headers['x-nf-client-connection-ip'] as string | undefined) ?? req.ip ?? 'unknown';
