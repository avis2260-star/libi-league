/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LocationCombobox from '@/components/admin/LocationCombobox';

const options = ['אולם רמות, בת-ים', 'מתנ"ס גילה, ירושלים', 'מועצה אזורית דרום השרון'];

function Harness({ initial = '', opts = options }: { initial?: string; opts?: string[] }) {
  const [v, setV] = useState(initial);
  return (
    <>
      <LocationCombobox value={v} onChange={setV} options={opts} placeholder="מיקום" />
      <output data-testid="value">{v}</output>
    </>
  );
}

describe('LocationCombobox', () => {
  it('lists every saved location when opened, even with a value already in the field', async () => {
    render(<Harness initial="מתנ&quot;ס גילה, ירושלים" />);
    await userEvent.click(screen.getByRole('combobox'));
    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(screen.getByText('📍 מיקומים שמורים (3)')).toBeInTheDocument();
  });

  it('picks a saved location with a click', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.click(screen.getByRole('option', { name: 'מועצה אזורית דרום השרון' }));
    expect(screen.getByTestId('value')).toHaveTextContent('מועצה אזורית דרום השרון');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('filters as you type and picks with the keyboard', async () => {
    render(<Harness />);
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'ירוש');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['מתנ"ס גילה, ירושלים']);
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(screen.getByTestId('value')).toHaveTextContent('מתנ"ס גילה, ירושלים');
  });

  it('keeps a new address typed in, and says it is new', async () => {
    render(<Harness />);
    await userEvent.type(screen.getByRole('combobox'), 'אולם חדש, חולון');
    expect(screen.getByText(/כתובת חדשה: «אולם חדש, חולון»/)).toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByTestId('value')).toHaveTextContent('אולם חדש, חולון');
  });

  it('closes on Escape and on a click outside', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'הצג מיקומים שמורים' }));
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('is a plain text field when nothing is saved yet', async () => {
    render(<Harness opts={[]} />);
    await userEvent.type(screen.getByRole('combobox'), 'כתובת');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByTestId('value')).toHaveTextContent('כתובת');
  });
});
