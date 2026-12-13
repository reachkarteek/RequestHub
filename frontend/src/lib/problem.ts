/** RFC 9457 Problem Details returned by the API. */
export interface Problem {
  type: string;
  title: string;
  status: number;
  detail?: string;
  requestId?: string;
  errors?: { field: string; message: string }[];
  current?: unknown;
}

export class ApiError extends Error {
  constructor(public readonly problem: Problem) {
    super(problem.detail || problem.title);
  }
  get status() {
    return this.problem.status;
  }
  /** Short problem slug, e.g. "invalid-transition". */
  get kind() {
    return this.problem.type.split('/').pop() ?? '';
  }
}

export function isProblem(v: unknown): v is Problem {
  return !!v && typeof v === 'object' && 'status' in v && 'title' in v;
}

/** Human-readable message for any thrown value. */
export function problemMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const fieldMsgs = err.problem.errors?.map((e) => (e.field ? `${e.field}: ${e.message}` : e.message));
    return [err.problem.detail || err.problem.title, ...(fieldMsgs ?? [])].filter(Boolean).join(' — ');
  }
  if (err instanceof Error) return err.message;
  return 'Something went wrong.';
}
