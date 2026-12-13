import { authFetch, apiUrl } from '../../api/client';
import { ApiError, isProblem } from '../../lib/problem';

/** Downloads an attachment through the authorized endpoint (needs the bearer token). */
export async function downloadAttachment(id: string, fileName: string): Promise<void> {
  const res = await authFetch(new Request(apiUrl(`/attachments/${id}`)));
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(isProblem(body) ? body : { type: 'about:blank', title: res.statusText, status: res.status });
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
