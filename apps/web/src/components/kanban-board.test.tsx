import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KanbanBoard } from './kanban-board.js';

type Card = { id: string; title: string; stage: string };

afterEach(() => {
  cleanup();
});

function dataTransfer() {
  const store: Record<string, string> = {};
  return {
    store,
    setData(type: string, value: string) {
      store[type] = value;
    },
    getData(type: string) {
      return store[type] ?? '';
    },
    effectAllowed: 'all',
    dropEffect: 'none',
  };
}

function renderBoard(onMove = vi.fn(), onActivate = vi.fn()) {
  const columns = [
    {
      key: 'SOURCED',
      name: 'Sourced',
      rail: 'info',
      items: [{ id: 's1', title: 'Ada Lovelace', stage: 'SOURCED' }],
    },
    { key: 'SCREENING', name: 'Screening', rail: 'purple', items: [] as Card[] },
  ];
  render(
    <KanbanBoard
      columns={columns}
      getItemId={(item) => item.id}
      renderCard={(item) => <p>{item.title}</p>}
      onMove={onMove}
      onActivate={onActivate}
    />,
  );
  return { onMove, onActivate };
}

describe('KanbanBoard', () => {
  it('opens a card on click', () => {
    const { onActivate } = renderBoard();
    fireEvent.click(screen.getByText('Ada Lovelace'));
    expect(onActivate).toHaveBeenCalledWith(expect.objectContaining({ id: 's1' }));
  });

  it('moves a card when dropped on another column', () => {
    const { onMove, onActivate } = renderBoard();
    const card = document.querySelector('[data-card-id="s1"]')!;
    const target = document.querySelector('[data-drop-column="SCREENING"]')!;
    const transfer = dataTransfer();
    fireEvent.dragStart(card, { dataTransfer: transfer });
    fireEvent.dragOver(target, { dataTransfer: transfer });
    fireEvent.drop(target, { dataTransfer: transfer });
    expect(onMove).toHaveBeenCalledWith(expect.objectContaining({ id: 's1' }), 'SCREENING');
    fireEvent.click(card);
    expect(onActivate).not.toHaveBeenCalled();
  });

  it('does not move when dropped on the same column', () => {
    const { onMove } = renderBoard();
    const card = document.querySelector('[data-card-id="s1"]')!;
    const source = document.querySelector('[data-drop-column="SOURCED"]')!;
    const transfer = dataTransfer();
    fireEvent.dragStart(card, { dataTransfer: transfer });
    fireEvent.drop(source, { dataTransfer: transfer });
    expect(onMove).not.toHaveBeenCalled();
  });
});
