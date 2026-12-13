import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { vi } from 'vitest';
import { CreateTicketPage } from '../../src/features/tickets/CreateTicketPage';
import * as client from '../../src/api/client';
import { ApiError } from '../../src/lib/problem';
import { server } from '../msw/server';
import { API, renderWithProviders, testUser } from '../utils';

// jsdom's FormData is not understood by Node's fetch, so the multipart call is mocked directly.
vi.mock('../../src/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/api/client')>();
  return { ...actual, apiRequest: vi.fn() };
});
const apiRequest = vi.mocked(client.apiRequest);

const lookups = {
  categories: [{ id: '11111111-1111-7111-8111-111111111111', name: 'Hardware', teamId: 't', active: true }],
  priorities: [
    { code: 'P1', name: 'Critical' },
    { code: 'P2', name: 'High' },
    { code: 'P3', name: 'Medium' },
    { code: 'P4', name: 'Low' },
  ],
  teams: [],
};

beforeEach(() => {
  apiRequest.mockReset();
  server.use(http.get(`${API}/lookups`, () => HttpResponse.json(lookups)));
});

async function fillAndSubmit() {
  await userEvent.type(await screen.findByLabelText(/title/i), 'Printer jammed');
  await userEvent.type(screen.getByLabelText(/description/i), 'Third floor printer jams on every page.');
  await userEvent.upload(screen.getByTestId('file-input'), new File(['hello'], 'notes.txt', { type: 'text/plain' }));
  await userEvent.click(screen.getByRole('button', { name: /submit request/i }));
}

describe('CreateTicketPage', () => {
  it('validates required fields', async () => {
    renderWithProviders(<CreateTicketPage />, { user: testUser() });
    await userEvent.click(await screen.findByRole('button', { name: /submit request/i }));
    expect(await screen.findByText('Title is required')).toBeInTheDocument();
    expect(screen.getByText('Description is required')).toBeInTheDocument();
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it('rejects oversize attachments before upload', async () => {
    renderWithProviders(<CreateTicketPage />, { user: testUser() });
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'huge.pdf', { type: 'application/pdf' });
    await userEvent.upload(await screen.findByTestId('file-input'), big);
    expect(await screen.findByText(/larger than 10 MB/)).toBeInTheDocument();
  });

  it('submits multipart data and shows the new reference', async () => {
    apiRequest.mockResolvedValue({ id: 'x', reference: 'SR-000042', status: 'NEW' });
    renderWithProviders(<CreateTicketPage />, { user: testUser() });
    await fillAndSubmit();
    expect(await screen.findByText('SR-000042')).toBeInTheDocument();
    await waitFor(() => expect(apiRequest).toHaveBeenCalledTimes(1));
    const [path, init] = apiRequest.mock.calls[0];
    const form = init!.body as FormData;
    expect(path).toBe('/tickets');
    expect(form.get('title')).toBe('Printer jammed');
    expect(form.get('priorityCode')).toBe('P3');
    expect((form.get('files') as File).name).toBe('notes.txt');
  });

  it('shows server problem details', async () => {
    apiRequest.mockRejectedValue(
      new ApiError({ type: 'x', title: 'Payload too large', status: 413, detail: 'notes.txt exceeds 10 MB.' }),
    );
    renderWithProviders(<CreateTicketPage />, { user: testUser() });
    await fillAndSubmit();
    expect(await screen.findByText('notes.txt exceeds 10 MB.')).toBeInTheDocument();
  });
});
