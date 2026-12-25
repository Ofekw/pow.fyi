import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComparePage } from '@/pages/ComparePage';
import { renderWithProviders } from '@/test/test-utils';

let fetchSpy: ReturnType<typeof spyOn>;

beforeEach(() => {
  localStorage.clear();
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));
});

afterEach(() => {
  fetchSpy.mockRestore();
});

describe('ComparePage', () => {
  it('adds and removes a searched resort', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ComparePage />, { initialEntries: ['/compare'] });

    expect(screen.getByText('Your mountains, one view.')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Add a resort/), 'Vail');
    await user.click(screen.getByRole('button', { name: /Vail Colorado/ }));
    const panel = screen.getByRole('article', { name: 'Vail forecast' });
    expect(within(panel).getByRole('link', { name: 'Vail' })).toHaveAttribute('href', '/resort/vail-co');

    await user.click(within(panel).getByRole('button', { name: 'Remove Vail from comparison' }));
    expect(screen.getByText('Your mountains, one view.')).toBeInTheDocument();
  });

  it('restores at most five unique valid resorts from the URL', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ComparePage />, {
      initialEntries: ['/compare?resort=vail-co&resort=vail-co&resort=unknown&resort=breckenridge-co&resort=aspen-snowmass-co&resort=steamboat-co&resort=telluride-co&resort=winter-park-co'],
    });

    expect(screen.getAllByRole('article')).toHaveLength(5);
    expect(screen.getByLabelText(/Add a resort/)).toBeDisabled();
    expect(screen.queryByRole('article', { name: 'Winter Park forecast' })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Elevation'), 'top');
    await user.selectOptions(screen.getByLabelText('Forecast day'), '2');
    expect(screen.getByLabelText('Elevation')).toHaveValue('top');
    expect(screen.getByLabelText('Forecast day')).toHaveValue('2');
    await user.click(screen.getByRole('button', { name: 'Remove Vail from comparison' }));
    expect(screen.getByLabelText(/Add a resort/)).toBeEnabled();
    expect(screen.getAllByRole('article')).toHaveLength(4);
  });
});
