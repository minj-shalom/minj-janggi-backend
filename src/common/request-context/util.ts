import { v4 as uuid } from 'uuid';
import { REQUEST_ID_TOKEN_HEADER } from '../constants/common.js';
import { RequestContext } from './request-context.dto.js';

export function createRequestContext(request: any): RequestContext {
  const ctx = new RequestContext();
  ctx.requestId = request.header?.(REQUEST_ID_TOKEN_HEADER) || uuid();
  ctx.ip = request.ip;
  ctx.url = request.originalUrl ?? request.url;
  return ctx;
}
