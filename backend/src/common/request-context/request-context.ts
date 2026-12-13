import { AsyncLocalStorage } from 'node:async_hooks';
import type { AuthUser } from '../auth-user';

export interface RequestContextStore {
  requestId: string;
  ip?: string;
  user?: AuthUser;
}

const als = new AsyncLocalStorage<RequestContextStore>();

export const RequestContext = {
  run<T>(store: RequestContextStore, fn: () => T): T {
    return als.run(store, fn);
  },
  get(): RequestContextStore | undefined {
    return als.getStore();
  },
  requestId(): string | undefined {
    return als.getStore()?.requestId;
  },
  setUser(user: AuthUser): void {
    const store = als.getStore();
    if (store) store.user = user;
  },
};
