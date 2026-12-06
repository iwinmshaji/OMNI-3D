import type { RequestHandler } from 'express';
import { randomId } from '../utils/ids.js';
import { TTL_MS } from '../config/env.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { sessionId: string } }
}

const COOKIE = 'omni_sid';
const VALID = /^[a-f0-9]{64}$/;

/** Anonymous, temporary browser session — no account, just a random HttpOnly id used for ownership checks. */
export const session: RequestHandler = (req, res, next) => {
  let sid = req.cookies?.[COOKIE] as string | undefined;
  if (!sid || !VALID.test(sid)) {
    sid = randomId(32);
    res.cookie(COOKIE, sid, {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure,
      maxAge: TTL_MS,
      path: '/',
    });
  }
  req.sessionId = sid;
  next();
};
