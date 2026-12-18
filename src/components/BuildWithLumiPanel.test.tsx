import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { localSnapshot } from '../data/localSnapshot';
import { emptyEpicEquipmentSelection } from '../domain/equipmentSelection';
import { BuildWithLumiPanel } from './BuildWithLumiPanel';

describe('Build with LUMI summary', () => {
  it('reads the same character, weapon type, and five equipment selections', () => {
    const equipment = emptyEpicEquipmentSelection();
    for (const slot of ['weapon', 'chest', 'head', 'arm', 'leg'] as const) {
      equipment[slot] = localSnapshot.equipment.find((item) => item.slot === slot)?.id ?? null;
    }
    const character = localSnapshot.characters[0];
    const weaponType = localSnapshot.weaponTypes[0];
    const html = renderToStaticMarkup(createElement(BuildWithLumiPanel, {
      data: localSnapshot, characterId: character.id, weaponTypeId: weaponType.id, equipment,
    }));
    expect(html).toContain(character.name);
    expect(html).toContain(weaponType.ko);
    for (const itemId of Object.values(equipment)) {
      expect(html).toContain(localSnapshot.equipment.find((item) => item.id === itemId)!.name);
    }
    expect(html).not.toContain('채팅');
  });

  it('shows readable empty selections before a build is chosen', () => {
    const html = renderToStaticMarkup(createElement(BuildWithLumiPanel, {
      data: localSnapshot, characterId: '', weaponTypeId: null,
      equipment: emptyEpicEquipmentSelection(),
    }));
    expect(html).toContain('현재 선택한 빌드');
    expect(html.match(/선택 안 함/g)).toHaveLength(7);
  });
});
