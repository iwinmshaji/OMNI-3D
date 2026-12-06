import { randomBytes } from 'node:crypto';

export const randomId = (bytes = 16) => randomBytes(bytes).toString('hex');
export const isId = (s: string) => /^[a-f0-9]{32}$/.test(s);
