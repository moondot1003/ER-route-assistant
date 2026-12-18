import type { GameData, EpicEquipmentSelection, EquipmentSlot } from '../domain/models';
import type { WeaponTypeId } from '../domain/weaponTypes';

interface Props {
  data: GameData;
  characterId: string;
  weaponTypeId: WeaponTypeId | null;
  equipment: EpicEquipmentSelection;
}

const slots: { id: EquipmentSlot; label: string }[] = [
  { id: 'weapon', label: '무기' }, { id: 'chest', label: '옷' },
  { id: 'head', label: '머리' }, { id: 'arm', label: '팔/장식' }, { id: 'leg', label: '다리' },
];

export function BuildWithLumiPanel({ data, characterId, weaponTypeId, equipment }: Props) {
  const characterName = data.characters.find((entry) => entry.id === characterId)?.name ?? '선택 안 함';
  const weaponName = data.weaponTypes.find((entry) => entry.id === weaponTypeId)?.ko ?? '선택 안 함';
  const equipmentById = new Map(data.equipment.map((item) => [item.id, item.name]));

  return <section className="panel lumi-build-panel" aria-labelledby="lumi-build-title">
    <div className="section-heading"><h2 id="lumi-build-title">현재 선택한 빌드</h2></div>
    <dl className="lumi-build-summary">
      <div><dt>실험체</dt><dd>{characterName}</dd></div>
      <div><dt>무기 유형</dt><dd>{weaponName}</dd></div>
    </dl>
    <h3>영웅 목표 장비</h3>
    <dl className="lumi-equipment-summary">
      {slots.map(({ id, label }) => <div key={id}><dt>{label}</dt>
        <dd>{equipment[id] ? equipmentById.get(equipment[id]!) ?? '선택 안 함' : '선택 안 함'}</dd></div>)}
    </dl>
  </section>;
}
