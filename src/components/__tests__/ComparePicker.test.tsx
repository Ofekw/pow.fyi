import { describe, it, expect, mock } from 'bun:test';
import { useRef } from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComparePicker } from '@/components/ComparePicker';
import { getResortBySlug } from '@/data/resorts';
import { renderWithProviders } from '@/test/test-utils';

const find = (slug: string) => getResortBySlug(slug)!;

function renderPicker(compared: string[] = []) {
  const onAdd = mock<(resort: { slug: string }) => void>(() => {});
  function Picker() {
    const trigger = useRef<HTMLButtonElement>(null);
    return (
      <ComparePicker
        resort={find('vail-co')}
        compared={compared.map(find)}
        onAdd={onAdd}
        trigger={trigger}
      />
    );
  }
  renderWithProviders(<Picker />);
  return { onAdd, button: screen.getByRole('button'), user: userEvent.setup() };
}

const optionNames = () => screen.getAllByRole('option').map((option) => option.textContent ?? '');

describe('ComparePicker', () => {
  it('suggests the five closest resorts that are not on the page yet', async () => {
    const { onAdd, button, user } = renderPicker(['beaver-creek-co']);
    await user.click(button);

    expect(screen.getByRole('combobox')).toHaveFocus();
    expect(screen.getByText('Near Vail')).toBeInTheDocument();
    const names = optionNames();
    expect(names).toHaveLength(5);
    expect(names.some((name) => /^(Vail|Beaver Creek)/.test(name))).toBe(false);

    await user.keyboard('{ArrowDown}{Enter}');
    expect(names[0]).toStartWith(find(onAdd.mock.calls[0]![0].slug).name);
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(button).toHaveFocus();
  });

  it('finds any other resort by name but does not add one twice', async () => {
    const { onAdd, button, user } = renderPicker(['beaver-creek-co']);
    await user.click(button);

    await user.keyboard('beaver creek');
    const added = screen.getByRole('option');
    expect(added).toHaveAttribute('aria-disabled', 'true');
    expect(added).toHaveTextContent('Added');
    await user.click(added);
    expect(onAdd).not.toHaveBeenCalled();

    await user.clear(screen.getByRole('combobox'));
    await user.keyboard('stevens pass');
    await user.click(screen.getByRole('option'));
    expect(onAdd.mock.calls[0]![0].slug).toBe('stevens-pass-wa');
  });

  it('closes on Escape and returns to the button', async () => {
    const { button, user } = renderPicker();
    await user.click(button);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(button).toHaveFocus();
  });

  it('explains the limit instead of opening at five resorts', async () => {
    const { button, user } = renderPicker([
      'beaver-creek-co', 'stevens-pass-wa', 'mt-baker-wa', 'crystal-mountain-wa',
    ]);
    expect(button).toHaveAccessibleDescription('5 of 5 resorts. Remove one to add another.');
    await user.click(button);
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
