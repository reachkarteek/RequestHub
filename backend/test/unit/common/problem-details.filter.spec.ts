import { BadRequestException, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { ProblemDetailsFilter, PROBLEM_BASE } from '../../../src/common/errors/problem-details.filter';
import {
  ConflictError,
  InvalidTransitionError,
  ValidationError,
} from '../../../src/common/errors/domain-errors';
import { RequestContext } from '../../../src/common/request-context/request-context';

function host(res: { status: jest.Mock; type: jest.Mock; send: jest.Mock; headersSent?: boolean }) {
  return {
    switchToHttp: () => ({ getResponse: () => res, getRequest: () => ({ originalUrl: '/api/v1/x' }) }),
  } as never;
}

function mockRes() {
  const res = { status: jest.fn(), type: jest.fn(), send: jest.fn(), headersSent: false };
  res.status.mockReturnValue(res);
  res.type.mockReturnValue(res);
  return res;
}

describe('ProblemDetailsFilter', () => {
  const filter = new ProblemDetailsFilter();

  it('maps domain validation errors with field errors and request id', () => {
    const body = RequestContext.run({ requestId: 'req-1' }, () =>
      filter.toProblem(new ValidationError('bad', [{ field: 'title', message: 'too long' }]), '/x'),
    );
    expect(body).toEqual({
      type: PROBLEM_BASE + 'validation-error',
      title: 'Validation failed',
      status: 400,
      detail: 'bad',
      instance: '/x',
      requestId: 'req-1',
      errors: [{ field: 'title', message: 'too long' }],
    });
  });

  it.each([
    [new ConflictError('stale'), 409, 'conflict'],
    [new InvalidTransitionError('nope'), 422, 'invalid-transition'],
    [new NotFoundException(), 404, 'not-found'],
    [new PayloadTooLargeException(), 413, 'payload-too-large'],
  ])('maps %p to %i', (err, status, type) => {
    const body = filter.toProblem(err);
    expect(body.status).toBe(status);
    expect(body.type).toBe(PROBLEM_BASE + type);
  });

  it('maps Nest validation message arrays to errors[]', () => {
    const body = filter.toProblem(new BadRequestException({ message: ['a is required'] }));
    expect(body.errors).toEqual([{ field: '', message: 'a is required' }]);
  });

  it('never leaks stack traces or internal messages for unknown errors', () => {
    const err = new Error('db password is hunter2');
    const res = mockRes();
    filter.catch(err, host(res));
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.type).toHaveBeenCalledWith('application/problem+json');
    const sent = res.send.mock.calls[0][0] as string;
    expect(sent).not.toContain('hunter2');
    expect(sent).not.toContain('stack');
    expect(JSON.parse(sent)).toMatchObject({ status: 500, type: PROBLEM_BASE + 'internal-error' });
  });
});
