import type { Equipment, EquipmentSelection, EquipmentSlot } from '../domain/models';
import type { WeaponTypeId } from '../domain/weaponTypes';
import { equipmentSlotLabels, equipmentSlots } from '../domain/equipmentSelection';
import { lateEquipmentOptions } from '../domain/buildSelections';
import { EquipmentDropdown } from './EquipmentDropdown';

interface Props {
  equipment: readonly Equipment[];
  sets: readonly EquipmentSelection[];
  characterId: string;
  weaponTypeId: WeaponTypeId | null;
  onAdd: () => void;
  onRemove: () => void;
  onChange: (index: number, slot: EquipmentSlot, itemId: string | null) => void;
}

export function LateEquipmentPanel({ equipment, sets, characterId, weaponTypeId, onAdd, onRemove, onChange }: Props) {
  return <section className="panel late-equipment-panel" aria-labelledby="late-equipment-title">
    <div className="section-heading section-heading-with-action">
      <h2 id="late-equipment-title">후반 장비 교체 계획</h2>
      <div className="late-equipment-actions">
        <button type="button" onClick={onAdd} disabled={sets.length >= 5} aria-label="후반 장비 세트 추가" title="세트 추가">+</button>
        <button type="button" onClick={onRemove} disabled={sets.length <= 1} aria-label="마지막 후반 장비 세트 제거" title="마지막 세트 제거">−</button>
      </div>
    </div>
    <div className="late-equipment-sets">
      {sets.map((set, index) => <div className="late-equipment-set" key={index}>
        <h3>세트 {index + 1}</h3>
        <div className="late-equipment-fields">{equipmentSlots.map((slot) => {
          const options = lateEquipmentOptions(equipment, slot, weaponTypeId, characterId);
          return <EquipmentDropdown key={slot} label={equipmentSlotLabels[slot]} value={set[slot]}
            selectedItem={options.find((item) => item.id === set[slot])}
            disabled={slot === 'weapon' && weaponTypeId === null} direct={options.map((item) => ({ item }))}
            directLabel={null} groupByRarity emptyMessage="후반 장비 후보 없음"
            onChange={(itemId) => onChange(index, slot, itemId)} />;
        })}</div>
      </div>)}
    </div>
  </section>;
}
