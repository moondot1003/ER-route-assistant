import { weaponTypes, type WeaponTypeId } from '../domain/weaponTypes';

interface Props {
  supportedTypes: WeaponTypeId[];
  value: WeaponTypeId | null;
  onChange: (weaponTypeId: WeaponTypeId | null) => void;
}

export function WeaponTypeSelector({ supportedTypes, value, onChange }: Props) {
  return <label className="field">
    <span className="field-label">출전 무기 유형</span>
    <select value={value ?? ''} disabled={supportedTypes.length === 0}
      onChange={(event) => onChange(event.target.value ? event.target.value as WeaponTypeId : null)}>
      <option value="">선택 안 함</option>
      {supportedTypes.map((id) => {
        const type = weaponTypes.find((entry) => entry.id === id);
        return <option key={id} value={id}>{type?.ko ?? id}</option>;
      })}
    </select>
  </label>;
}
