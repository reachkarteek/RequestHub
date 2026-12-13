import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { RequestContext } from './request-context';

const VALID_ID = /^[A-Za-z0-9._:-]{1,100}$/;

/** Accepts or generates `x-request-id`, echoes it, and stores it in AsyncLocalStorage. */
export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  const requestId = incoming && VALID_ID.test(incoming) ? incoming : randomUUID();
  req.headers['x-request-id'] = requestId;
  res.setHeader('x-request-id', requestId);
  RequestContext.run({ requestId, ip: req.ip }, () => next());
}
