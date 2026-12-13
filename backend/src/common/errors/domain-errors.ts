/** Domain errors mapped to RFC 9457 Problem Details by ProblemDetailsFilter. */
export interface FieldError {
  field: string;
  message: string;
}

export abstract class DomainError extends Error {
  abstract readonly status: number;
  abstract readonly type: string;
  abstract readonly title: string;
  constructor(
    public readonly detail?: string,
    public readonly errors?: FieldError[],
  ) {
    super(detail);
  }
}

export class ValidationError extends DomainError {
  readonly status = 400;
  readonly type = 'validation-error';
  readonly title = 'Validation failed';
}
export class UnauthorizedError extends DomainError {
  readonly status = 401;
  readonly type = 'unauthorized';
  readonly title = 'Authentication required';
}
export class ForbiddenError extends DomainError {
  readonly status = 403;
  readonly type = 'forbidden';
  readonly title = 'Not permitted';
}
export class PasswordChangeRequiredError extends DomainError {
  readonly status = 403;
  readonly type = 'password-change-required';
  readonly title = 'Password change required';
}
export class NotFoundError extends DomainError {
  readonly status = 404;
  readonly type = 'not-found';
  readonly title = 'Not found';
}
export class ConflictError extends DomainError {
  readonly status = 409;
  readonly type = 'conflict';
  readonly title = 'Conflict';
  constructor(
    detail?: string,
    public readonly current?: unknown,
  ) {
    super(detail);
  }
}
export class PayloadTooLargeError extends DomainError {
  readonly status = 413;
  readonly type = 'payload-too-large';
  readonly title = 'Payload too large';
}
export class InvalidTransitionError extends DomainError {
  readonly status = 422;
  readonly type = 'invalid-transition';
  readonly title = 'Transition not allowed';
}
export class UnprocessableError extends DomainError {
  readonly status = 422;
  readonly type = 'unprocessable';
  readonly title = 'Request cannot be processed';
}
export class LockedError extends DomainError {
  readonly status = 423;
  readonly type = 'account-locked';
  readonly title = 'Account temporarily locked';
}
export class ServiceUnavailableError extends DomainError {
  readonly status = 503;
  readonly type = 'service-unavailable';
  readonly title = 'Service unavailable';
}
