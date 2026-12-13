import { ValidationPipe, type ValidationError as CvError } from '@nestjs/common';
import { ValidationError, type FieldError } from './errors/domain-errors';

function flatten(errors: CvError[], parent = ''): FieldError[] {
  return errors.flatMap((e) => {
    const field = parent ? `${parent}.${e.property}` : e.property;
    const own = Object.values(e.constraints ?? {}).map((message) => ({ field, message }));
    return [...own, ...flatten(e.children ?? [], field)];
  });
}

export const globalValidationPipe = () =>
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) => new ValidationError('One or more fields are invalid.', flatten(errors)),
  });
