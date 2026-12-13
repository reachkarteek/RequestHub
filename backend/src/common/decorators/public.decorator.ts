import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';
/** Opt an endpoint out of the global deny-by-default JwtAuthGuard. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ALLOW_PENDING_PASSWORD = 'allowPendingPassword';
/** Endpoint stays reachable while the user has a forced password change pending (FR-006). */
export const AllowWhilePasswordChangePending = () => SetMetadata(ALLOW_PENDING_PASSWORD, true);
