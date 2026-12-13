import { render, screen } from '@testing-library/react';
import { SlaBadge } from '../../src/components/SlaBadge';

const base = {
  responseDueAt: '2026-12-14T11:00:00Z',
  resolutionDueAt: '2026-12-14T20:00:00Z',
  firstRespondedAt: null,
};

describe('SlaBadge', () => {
  it('shows on-track state with remaining time', () => {
    render(<SlaBadge sla={{ ...base, state: 'ON_TRACK', remainingSeconds: 2 * 3600 + 5 * 60 }} />);
    expect(screen.getByText('On track · 2h 5m left')).toBeInTheDocument();
  });

  it('shows at-risk in warning colour', () => {
    render(<SlaBadge sla={{ ...base, state: 'AT_RISK', remainingSeconds: 1800 }} />);
    const chip = screen.getByText('At risk · 30m left').closest('.MuiChip-root');
    expect(chip?.className).toMatch(/colorWarning/);
  });

  it('shows overdue time when breached', () => {
    render(<SlaBadge sla={{ ...base, state: 'BREACHED', remainingSeconds: -3600 }} />);
    const chip = screen.getByText('Breached · 1h 0m over').closest('.MuiChip-root');
    expect(chip?.className).toMatch(/colorError/);
  });

  it('shows paused without a countdown', () => {
    render(<SlaBadge sla={{ ...base, state: 'PAUSED', remainingSeconds: null }} />);
    expect(screen.getByText('Paused')).toBeInTheDocument();
  });

  it('renders a dash when no SLA applies', () => {
    render(<SlaBadge sla={undefined} />);
    expect(screen.getByLabelText('No SLA')).toBeInTheDocument();
  });
});
