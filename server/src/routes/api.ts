import { Router } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';
import { clientIp } from '../utils/clientIp.js';
import { upload } from '../controllers/upload.controller.js';
import { complete, download, generate, getConfig, remove, result, status } from '../controllers/generate.controller.js';

const uploader = multer({
  storage: multer.memoryStorage(), // files live only in memory until processed into the temporary store
  limits: { fileSize: env.MAX_FILE_SIZE_MB * 1024 * 1024, files: 4, fields: 4 },
  fileFilter: (_req, file, cb) => /^image\/(jpeg|png|webp)$/.test(file.mimetype)
    ? cb(null, true)
    : cb(new HttpError(400, 'UNSUPPORTED_TYPE', `"${file.originalname}" must be a JPG, PNG or WebP image.`)),
});

const limited = (max: number) => rateLimit({
  windowMs: 60_000,
  limit: max,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: clientIp,
  validate: { ip: false },
  message: { error: { code: 'RATE_LIMITED', message: 'Too many requests — please slow down and try again in a minute.' } },
});

export const api = Router();
api.use(limited(env.RATE_LIMIT_PER_MINUTE));

api.get('/health', (_req, res) => res.json({ ok: true }));
api.get('/config', getConfig);
api.post('/upload', limited(10), uploader.array('images', 4), upload);
api.post('/generate', limited(5), generate);
api.get('/generate/:taskId/status', status);
api.get('/generate/:taskId/result', result);
api.post('/generate/:taskId/complete', complete);
api.get('/generate/:taskId/download/:format', download);
api.delete('/generate/:taskId', remove);
