import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { RequestContext } from '../request-context/request-context';
import { ConflictError, DomainError, FieldError } from './domain-errors';

export const PROBLEM_BASE = 'https://srmp.local/problems/';

export interface ProblemBody {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  requestId?: string;
  errors?: FieldError[];
  current?: unknown;
}

const HTTP_TYPES: Record<number, [string, string]> = {
  400: ['validation-error', 'Validation failed'],
  401: ['unauthorized', 'Authentication required'],
  403: ['forbidden', 'Not permitted'],
  404: ['not-found', 'Not found'],
  409: ['conflict', 'Conflict'],
  413: ['payload-too-large', 'Payload too large'],
  422: ['unprocessable', 'Request cannot be processed'],
  423: ['account-locked', 'Account temporarily locked'],
  429: ['too-many-requests', 'Too many requests'],
  503: ['service-unavailable', 'Service unavailable'],
};

/** Converts any thrown error into RFC 9457 application/problem+json; never leaks stacks. */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ProblemDetails');

  toProblem(exception: unknown, instance?: string): ProblemBody {
    const requestId = RequestContext.requestId();
    if (exception instanceof DomainError) {
      const body: ProblemBody = {
        type: PROBLEM_BASE + exception.type,
        title: exception.title,
        status: exception.status,
        detail: exception.detail,
        instance,
        requestId,
      };
      if (exception.errors?.length) body.errors = exception.errors;
      if (exception instanceof ConflictError && exception.current !== undefined)
        body.current = exception.current;
      return body;
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const [type, title] = HTTP_TYPES[status] ?? ['http-error', 'Request failed'];
      const resp = exception.getResponse();
      let detail: string | undefined;
      let errors: FieldError[] | undefined;
      if (typeof resp === 'string') detail = resp;
      else if (resp && typeof resp === 'object') {
        const msg = (resp as { message?: unknown }).message;
        if (Array.isArray(msg)) errors = msg.map((m) => ({ field: '', message: String(m) }));
        else if (typeof msg === 'string') detail = msg;
      }
      const body: ProblemBody = { type: PROBLEM_BASE + type, title, status, detail, instance, requestId };
      if (errors) body.errors = errors;
      return body;
    }
    return {
      type: PROBLEM_BASE + 'internal-error',
      title: 'Internal server error',
      status: 500,
      detail: 'An unexpected error occurred.',
      instance,
      requestId,
    };
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<{ originalUrl?: string; url?: string }>();
    const body = this.toProblem(exception, req?.originalUrl ?? req?.url);
    if (body.status >= 500) {
      this.logger.error(
        { err: exception instanceof Error ? { message: exception.message, stack: exception.stack } : exception, requestId: body.requestId },
        'Unhandled error',
      );
    }
    if (res.headersSent) return;
    res.status(body.status).type('application/problem+json').send(JSON.stringify(body));
  }
}
