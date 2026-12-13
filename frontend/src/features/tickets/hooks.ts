import { useQuery } from '@tanstack/react-query';
import { api, unwrap, type Schemas } from '../../api/client';

export type Ticket = Schemas['TicketDetail'];
export type TicketSummary = Schemas['TicketSummary'];
export type Lookups = { categories: Schemas['Category'][]; priorities: Schemas['Priority'][]; teams: Schemas['Team'][] };

export function useLookups() {
  return useQuery({
    queryKey: ['lookups'],
    queryFn: async () => unwrap(await api.GET('/lookups')) as Lookups,
    staleTime: 5 * 60_000,
  });
}

export function useTicket(id: string | undefined) {
  return useQuery({
    queryKey: ['ticket', id],
    enabled: !!id,
    queryFn: async () => unwrap(await api.GET('/tickets/{ticketId}', { params: { path: { ticketId: id! } } })),
  });
}

export const ticketKeys = {
  all: ['tickets'] as const,
  detail: (id: string) => ['ticket', id] as const,
};
