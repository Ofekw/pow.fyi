import { describe, expect, it, mock } from 'bun:test';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { getResortBySlug } from '@/data/resorts';
import { ResortComparison } from '@/components/ResortComparison';
import { renderWithProviders } from '@/test/test-utils';

function ComparisonHarness() {
  const [favorites, setFavorites] = useState<string[]>([]);
  return (
    <ResortComparison
      resort={getResortBySlug('vail-co')!}
      isFav={(slug) => favorites.includes(slug)}
      onToggleFavorite={(slug) => setFavorites((current) =>
        current.includes(slug) ? current.filter((item) => item !== slug) : [...current, slug])}
    />
  );
}

describe('ResortComparison', () => {
  it('searches and compares a resort without changing favorites', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ComparisonHarness />);

    const toggle = screen.getByRole('button', { name: 'Compare resorts' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    const search = screen.getByRole('combobox', { name: 'Search resorts' });
    expect(search).toHaveFocus();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await user.type(search, 'vail');
    expect(within(screen.getByRole('listbox')).queryByRole('option', { name: /Vail/ })).not.toBeInTheDocument();
    await user.clear(search);
    await user.type(search, 'breckenridge');
    await user.keyboard('{ArrowDown}{Enter}');

    expect(screen.getByRole('heading', { name: 'Snowfall comparison' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Vail forecast' })).toHaveAttribute('href', '/resort/vail-co');
    expect(screen.getByRole('link', { name: 'Breckenridge forecast' })).toHaveAttribute('href', '/resort/breckenridge-co');
    expect(screen.getByRole('button', { name: 'Add Vail to favorites' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add Breckenridge to favorites' }));
    expect(screen.getByRole('button', { name: 'Remove Breckenridge from favorites' })).toBeInTheDocument();

    await user.click(toggle);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Snowfall comparison' })).toBeInTheDocument();
  });

  it('allows replacing the selected resort and reports no matches', async () => {
    const user = userEvent.setup();
    const toggleFavorite = mock(() => {});
    renderWithProviders(
      <ResortComparison resort={getResortBySlug('vail-co')!} isFav={() => false} onToggleFavorite={toggleFavorite} />,
    );
    await user.click(screen.getByRole('button', { name: 'Compare resorts' }));
    const search = screen.getByRole('combobox');
    await user.type(search, 'breckenridge');
    await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Breckenridge/ }));
    await user.type(search, 'nothingmatches');
    expect(screen.getByText(/No resorts match/)).toBeInTheDocument();
    await user.clear(search);
    await user.type(search, 'snowbird');
    await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Snowbird/ }));
    expect(screen.getByRole('link', { name: 'Snowbird forecast' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Breckenridge forecast' })).not.toBeInTheDocument();
    expect(toggleFavorite).not.toHaveBeenCalled();
  });
});
