import { describe, expect, it } from 'vitest';
import { createIconMetadata } from './iconMetadata';

describe('shared icon metadata', () => {
  it('keeps verified asset identifiers without inventing image URLs', () => {
    const icons = createIconMetadata({
      characters: [{ id: 'official:character:1', name: '재키', supportedWeaponTypes: [], resource: 'Jackie' }],
      weaponTypes: [{ id: 'glove', ko: '글러브' }],
      items: [{ id: 'official:item:100', name: '실험 장비' }],
      tacticalSkills: [{ code: 30, name: '실험 전술', iconKey: 'VSkillIcon_4000000' }],
      traits: [{ code: 7000601, name: '실험 특성' }],
    });
    expect(icons.characters.get('official:character:1')).toMatchObject({ assetKey: 'Jackie', imageUrl: null });
    expect(icons.tacticalSkills.get(30)).toMatchObject({ assetKey: 'VSkillIcon_4000000', imageUrl: null });
    expect(icons.weaponTypes.get('glove')).toMatchObject({ name: '글러브', imageUrl: null });
    expect(icons.items.get('official:item:100')).toMatchObject({ name: '실험 장비', imageUrl: null });
    expect(icons.traits.get(7000601)).toMatchObject({ name: '실험 특성', imageUrl: null });
  });
});
