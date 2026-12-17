import { useRef } from 'react';
import type { Trait, TraitGroup } from '../domain/models';

interface Props {
  label: string;
  value: number | null;
  options: readonly Trait[];
  group: TraitGroup | null;
  onChange: (id: number | null) => void;
}

export function TraitDropdown({ label, value, options, group, onChange }: Props) {
  const details = useRef<HTMLDetailsElement>(null);
  const selected = options.find((trait) => trait.id === value);
  const disabled = !group || options.length === 0;
  function choose(id: number | null) {
    onChange(id);
    if (details.current) details.current.open = false;
  }
  return <div className="equipment-dropdown trait-dropdown">
    <span className="field-label">{label}</span>
    <details ref={details} className="dropdown-details" onToggle={() => {
      const node = details.current;
      if (!node?.open) return;
      node.classList.remove('dropdown-details--up');
      const menu = node.querySelector('.dropdown-menu');
      if (menu && menu.getBoundingClientRect().bottom > window.innerHeight &&
        node.getBoundingClientRect().top > menu.getBoundingClientRect().height) node.classList.add('dropdown-details--up');
    }} onKeyDown={(event) => {
      if (event.key === 'Escape' && details.current) {
        details.current.open = false;
        details.current.querySelector('summary')?.focus();
      }
      if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && details.current?.open) {
        const buttons = [...details.current.querySelectorAll<HTMLButtonElement>('.dropdown-menu button')];
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        buttons[(index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
        event.preventDefault();
      }
    }}>
      <summary aria-label={`${label}: ${selected?.name ?? '선택 안 함'}`} aria-disabled={disabled}
        tabIndex={disabled ? -1 : 0} onClick={(event) => { if (disabled) event.preventDefault(); }}
        className={`dropdown-trigger${selected ? ` trait-group--${selected.group}` : ''}`}>
        {selected?.name ?? '선택 안 함'}
      </summary>
      {!disabled && <div className="dropdown-menu" role="listbox" aria-label={`${label} 목록`}>
        <button type="button" role="option" aria-selected={value === null} className="dropdown-option"
          onClick={() => choose(null)}>선택 안 함</button>
        {options.map((trait) => <button key={trait.id} type="button" role="option" aria-selected={value === trait.id}
          className={`dropdown-option trait-group--${trait.group}`} onClick={() => choose(trait.id)}>{trait.name}</button>)}
      </div>}
    </details>
  </div>;
}
