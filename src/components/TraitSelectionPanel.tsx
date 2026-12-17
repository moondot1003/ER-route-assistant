import type { Trait, TraitGroup } from '../domain/models';
import type { TraitSelection, TraitSlot } from '../domain/selectionState';
import { reconcileTraitSelection, traitGroups, traitOptions } from '../domain/buildSelections';
import { TraitDropdown } from './TraitDropdown';

interface Props {
  traits: readonly Trait[];
  value: TraitSelection;
  onGroupChange: (side: 'primary' | 'secondary', group: TraitGroup | null) => void;
  onChange: (slot: TraitSlot, id: number | null) => void;
}

const primaryFields: readonly { slot: TraitSlot; label: string }[] = [
  { slot: 'core', label: '핵심' }, { slot: 'primarySub1', label: '좌특성' },
  { slot: 'primarySub2', label: '우특성' },
];
const secondaryFields: readonly { slot: TraitSlot; label: string }[] = [
  { slot: 'secondarySub1', label: '좌특성' }, { slot: 'secondarySub2', label: '우특성' },
];

export function TraitSelectionPanel({ traits, value, onGroupChange, onChange }: Props) {
  const validValue = reconcileTraitSelection(value);
  function groupFields(side: 'primary' | 'secondary') {
    const selectedGroup = side === 'primary' ? validValue.primaryGroup : validValue.secondaryGroup;
    const otherGroup = side === 'primary' ? validValue.secondaryGroup : validValue.primaryGroup;
    const title = side === 'primary' ? '주특성' : '부특성';
    const fields = side === 'primary' ? primaryFields : secondaryFields;
    return <div className="trait-group" key={side}>
      <h3 className={selectedGroup ? `trait-group--${selectedGroup}` : undefined}>{title}</h3>
      <div className="trait-fields">
        <label className="field trait-group-field">
          <span className="field-label">{title}군</span>
          <select className={selectedGroup ? `trait-group--${selectedGroup}` : undefined}
            value={selectedGroup ?? ''} disabled={traits.length === 0}
            onChange={(event) => onGroupChange(side, event.target.value ? event.target.value as TraitGroup : null)}>
            <option value="">선택 안 함</option>
            {traitGroups.filter(({ id }) => id !== otherGroup && traits.some((trait) => trait.group === id))
              .map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        {fields.map(({ slot, label }) => {
          const options = traitOptions(traits, selectedGroup, slot);
          return <TraitDropdown key={slot} label={`${title} ${label}`} value={validValue[slot]}
            options={options} group={selectedGroup} onChange={(id) => onChange(slot, id)} />;
        })}
      </div>
    </div>;
  }
  return <section className="panel trait-panel" aria-labelledby="trait-title">
    <div className="section-heading"><h2 id="trait-title">특성 선택</h2></div>
    <div className="trait-groups">{groupFields('primary')}{groupFields('secondary')}</div>
  </section>;
}
