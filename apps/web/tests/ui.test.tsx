import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatusBadge } from '../src/components/ui/Badge';
import { EmptyState, ErrorState } from '../src/components/ui/States';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/dashboard',
}));

describe('SupplySphere UI Components', () => {
  it('renders StatusBadge with formatted label', () => {
    render(<StatusBadge status="PARTIALLY_RECEIVED" />);
    expect(screen.getByText('PARTIALLY RECEIVED')).toBeInTheDocument();
  });

  it('renders EmptyState and ErrorState accessibly', () => {
    render(
      <>
        <EmptyState title="No items" description="Create an item first" />
        <ErrorState message="Backend unreachable" />
      </>
    );
    expect(screen.getByText('No items')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Backend unreachable');
  });
});
