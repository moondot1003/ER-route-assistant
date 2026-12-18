import { useEffect, useMemo, useState } from 'react';
import { loadGameDataWithFallback } from './data/catalogRepository';
import { acquisitionForBasicMaterialWithData, calculateSelectedEquipmentMaterials } from './data/craftingRequirements';
import { selectEpicEquipment } from './domain/equipmentSelection';
import type { GameData } from './domain/models';
import type { WeaponTypeId } from './domain/weaponTypes';
import { CharacterSelector } from './components/CharacterSelector';
import { EquipmentSelectionPanel } from './components/EquipmentSelectionPanel';
import { CraftableEquipmentPanel } from './components/CraftableEquipmentPanel';
import { RequiredMaterialsPanel } from './components/RequiredMaterialsPanel';
import { LumiaMapPanel } from './components/LumiaMapPanel';
import { WeaponTypeSelector } from './components/WeaponTypeSelector';
import { TacticalSkillSelector } from './components/TacticalSkillSelector';
import { TraitSelectionPanel } from './components/TraitSelectionPanel';
import { LateEquipmentPanel } from './components/LateEquipmentPanel';
import { DataStatusNotice } from './components/DataStatusNotice';
import { WorkspaceTabs, type WorkspaceTab } from './components/WorkspaceTabs';
import { BuildWithLumiPanel } from './components/BuildWithLumiPanel';
import { adjustDroneQuantityInMaterialPlan, deriveMaterialTables, designateCandidateDroneMaterial, reconcileMaterialPlan, setMaterialPlanRoute } from './domain/materialPlan';
import { findCraftableEquipment } from './domain/craftableEquipment';
import type { EquipmentSlot } from './domain/models';
import { recommendRoutes } from './domain/routeRecommendations';
import { RouteRecommendationsPanel } from './components/RouteRecommendationsPanel';
import { regionMapPositions } from './data/regionMapPositions';
import { toggleRouteRegion } from './domain/activeRoute';
import { changeCharacterSelection, changeWeaponSelection, emptySelectionState, resetSurvivorSelection } from './domain/selectionState';
import { applyCharacterEquipmentRules, resetChangeableEquipment } from './domain/specialEquipment';
import { addLateEquipmentSet, reconcileLateEquipment, removeLateEquipmentSet, selectLateEquipment,
  selectTacticalSkill, selectTrait, selectTraitGroup } from './domain/buildSelections';
import { copyBuildSelection } from './domain/lumiBuild';
import type { SelectionState } from './domain/selectionState';

const emptyAvailability = new Map<string, ReadonlySet<string>>();

export default function App() {
  const [catalog, setCatalog] = useState<GameData | null>(null);
  const [selection, setSelection] = useState(emptySelectionState);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('route-maker');
  const [lumiInitialSelection, setLumiInitialSelection] = useState<SelectionState | null>(null);
  const { characterId: selectedCharacterId, weaponTypeId: selectedWeaponTypeId, equipment: selectedEpicEquipment } = selection;
  const [activeRoute, setActiveRoute] = useState<string[]>([]);
  const [droneQuantities, setDroneQuantities] = useState<Record<string, number>>({});
  const [includeDroneRoutes, setIncludeDroneRoutes] = useState(true);
  const [error, setError] = useState('');
  const [usingFallback, setUsingFallback] = useState(false);

  useEffect(() => {
    let active = true;
    setCatalog(null);
    loadGameDataWithFallback().then(({ data, usingFallback }) => {
      if (!active) return;
      setCatalog(data);
      setUsingFallback(usingFallback);
      setSelection(emptySelectionState());
      setActiveRoute([]);
      setDroneQuantities({});
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : '데이터를 불러오지 못했습니다.');
    });
    return () => { active = false; };
  }, []);

  const { materials, materialError } = useMemo(() => {
    if (!catalog) return { materials: [] as ReturnType<typeof acquisitionForBasicMaterialWithData>[], materialError: '' };
    try {
      return { materials: calculateSelectedEquipmentMaterials(selectedEpicEquipment, selectedWeaponTypeId, catalog, selectedCharacterId)
        .basicMaterials.map((material) => acquisitionForBasicMaterialWithData(material, catalog)), materialError: '' };
    } catch (cause) {
      return { materials: [] as ReturnType<typeof acquisitionForBasicMaterialWithData>[],
        materialError: cause instanceof Error ? cause.message : '알 수 없는 계산 오류' };
    }
  }, [catalog, selectedEpicEquipment, selectedWeaponTypeId, selectedCharacterId]);
  const availability = catalog?.materialAvailability ?? emptyAvailability;
  const routeRegionIds = activeRoute.length > 0 ? activeRoute : null;
  const materialPlan = useMemo(() => reconcileMaterialPlan(
    { routeRegionIds, droneQuantities }, materials, availability,
  ), [routeRegionIds, droneQuantities, materials, availability]);
  useEffect(() => {
    if (JSON.stringify(droneQuantities) !== JSON.stringify(materialPlan.droneQuantities)) {
      setDroneQuantities(materialPlan.droneQuantities);
    }
  }, [droneQuantities, materialPlan]);
  useEffect(() => {
    if (!catalog) return;
    const cleaned = reconcileLateEquipment(selection.lateEquipment, catalog.equipment, selectedWeaponTypeId, selectedCharacterId);
    if (JSON.stringify(cleaned) !== JSON.stringify(selection.lateEquipment)) {
      setSelection((current) => ({ ...current, lateEquipment: reconcileLateEquipment(
        current.lateEquipment, catalog.equipment, current.weaponTypeId, current.characterId,
      ) }));
    }
  }, [catalog, selection.lateEquipment, selectedWeaponTypeId, selectedCharacterId]);

  const craftable = useMemo(() => findCraftableEquipment(
    activeRoute, selectedWeaponTypeId, availability, catalog ?? undefined, selectedCharacterId,
  ), [activeRoute, selectedWeaponTypeId, availability, catalog, selectedCharacterId]);

  if (error) return <main className="app-shell"><p role="alert" className="error">{error}</p></main>;
  if (!catalog) return <main className="app-shell"><p>공식 게임 데이터를 조회하는 중…</p></main>;

  const character = catalog.characters.find((entry) => entry.id === selectedCharacterId);
  if (selectedCharacterId && !character) return <main className="app-shell"><p role="alert" className="error">실험체를 찾을 수 없습니다.</p></main>;

  const selectedType = catalog.weaponTypes.find((type) => type.id === selectedWeaponTypeId);
  const materialTables = deriveMaterialTables(materials, materialPlan, availability);
  const hasSelection = Object.values(selectedEpicEquipment).some(Boolean);
  let routeError = materialError;
  let recommendations: ReturnType<typeof recommendRoutes> = [];
  if (hasSelection && !routeError) {
    try {
      recommendations = recommendRoutes(materials, catalog.regions, availability, 20, includeDroneRoutes);
    } catch (cause) {
      routeError = cause instanceof Error ? cause.message : '알 수 없는 추천 오류';
    }
  }

  function selectCharacter(characterId: string) {
    if (characterId && !catalog?.characters.some((entry) => entry.id === characterId)) return;
    setSelection((current) => {
      const changed = changeCharacterSelection(current, characterId);
      return catalog ? { ...changed, equipment: applyCharacterEquipmentRules(changed.equipment, catalog, characterId),
        lateEquipment: reconcileLateEquipment(changed.lateEquipment, catalog.equipment, changed.weaponTypeId, characterId) } : changed;
    });
  }

  function selectWeaponType(weaponTypeId: WeaponTypeId | null) {
    if (weaponTypeId !== null && (!catalog?.weaponTypes.some((type) => type.id === weaponTypeId) ||
      !character?.supportedWeaponTypes.includes(weaponTypeId))) return;
    setSelection((current) => {
      const changed = changeWeaponSelection(current, weaponTypeId);
      return catalog ? { ...changed, equipment: applyCharacterEquipmentRules(changed.equipment, catalog, changed.characterId),
        lateEquipment: reconcileLateEquipment(changed.lateEquipment, catalog.equipment, weaponTypeId, changed.characterId) } : changed;
    });
  }

  function updateRoute(nextRoute: string[]) {
    setActiveRoute(nextRoute);
    setDroneQuantities((current) => setMaterialPlanRoute(
      { routeRegionIds, droneQuantities: current }, nextRoute.length > 0 ? nextRoute : null,
      materials, availability,
    ).droneQuantities);
  }

  function selectCraftable(slot: EquipmentSlot, itemId: string | null) {
    if (!catalog) return;
    const nextEquipment = selectEpicEquipment(selectedEpicEquipment, slot, itemId, selectedWeaponTypeId, catalog.equipment, selectedCharacterId);
    setSelection((current) => ({ ...current, equipment: nextEquipment }));
    if (!itemId) return;
    const candidate = [...craftable[slot].oneDrone].find((entry) => entry.item.id === itemId);
    if (!candidate?.droneMaterial) return;
    const combined = calculateSelectedEquipmentMaterials(nextEquipment, selectedWeaponTypeId, catalog, selectedCharacterId)
      .basicMaterials.map((material) => acquisitionForBasicMaterialWithData(material, catalog));
    setDroneQuantities((current) => designateCandidateDroneMaterial(
      { routeRegionIds, droneQuantities: current }, candidate.droneMaterial!.itemId,
      combined, availability,
    ).droneQuantities);
  }

  function changeWorkspaceTab(tab: WorkspaceTab) {
    if (tab === 'lumi' && lumiInitialSelection === null) setLumiInitialSelection(copyBuildSelection(selection));
    setActiveTab(tab);
  }

  return (
    <main className="app-shell">
      <WorkspaceTabs activeTab={activeTab} onChange={changeWorkspaceTab} />

      <div id="route-maker-panel" role="tabpanel" aria-labelledby="route-maker-tab" hidden={activeTab !== 'route-maker'}>
      <DataStatusNotice data={catalog} usingFallback={usingFallback} />

      <div className="workspace-grid">
        <div className="workspace-column">
          <section className="panel selection-panel" aria-labelledby="selection-title">
            <div className="section-heading section-heading-with-action">
              <h2 id="selection-title">실험체·무기·전술 스킬</h2>
              <button className="reset-button" type="button" onClick={() => setSelection(resetSurvivorSelection())}>초기화</button>
            </div>
            <div className="form-grid">
              <CharacterSelector characters={catalog.characters} value={selectedCharacterId} onChange={selectCharacter} />
              <WeaponTypeSelector supportedTypes={character?.supportedWeaponTypes ?? []} value={selectedWeaponTypeId} onChange={selectWeaponType} />
              <TacticalSkillSelector skills={catalog.tacticalSkills} value={selection.tacticalSkillId}
                onChange={(id) => setSelection((current) => selectTacticalSkill(current, id, catalog.tacticalSkills))} />
            </div>
            <p className="selection-summary">{character ? `${character.name} · ${selectedType?.ko ?? '무기 유형 선택 안 함'}` : '실험체 선택 안 함'}</p>
            {catalog.metadata.source === 'official-api' && selectedWeaponTypeId &&
              !catalog.startingInventory.commonWeaponByType[selectedWeaponTypeId] &&
              !catalog.equipment.some((item) => item.weaponTypeId === selectedWeaponTypeId && item.usage?.ownerCharacterId === selectedCharacterId && item.usage.providedByPassive) &&
              <p className="route-shortfall-note">이 무기 유형의 시작 장비가 확인되지 않아 제작 재료와 루트를 계산할 수 없습니다.</p>}
          </section>

          <TraitSelectionPanel traits={catalog.traits} value={selection.traits}
            onGroupChange={(side, group) => setSelection((current) => selectTraitGroup(current, side, group, catalog.traits))}
            onChange={(slot, id) => setSelection((current) => selectTrait(current, slot, id, catalog.traits))} />

          <EquipmentSelectionPanel
            equipment={catalog.equipment}
            characterId={selectedCharacterId}
            weaponTypeId={selectedWeaponTypeId}
            selection={selectedEpicEquipment}
            onChange={(slot, itemId) => { setSelection((current) => ({ ...current, equipment:
              selectEpicEquipment(current.equipment, slot, itemId, current.weaponTypeId, catalog.equipment, current.characterId) })); }}
            onReset={() => { setSelection((current) => ({ ...current, equipment:
              resetChangeableEquipment(current.equipment, catalog, current.characterId) })); }}
          />

          <LateEquipmentPanel equipment={catalog.equipment} sets={selection.lateEquipment}
            characterId={selectedCharacterId} weaponTypeId={selectedWeaponTypeId}
            onAdd={() => setSelection((current) => ({ ...current, lateEquipment: addLateEquipmentSet(current.lateEquipment) }))}
            onRemove={() => setSelection((current) => ({ ...current, lateEquipment: removeLateEquipmentSet(current.lateEquipment) }))}
            onChange={(index, slot, itemId) => setSelection((current) => ({ ...current,
              lateEquipment: selectLateEquipment(current.lateEquipment, index, slot, itemId,
                catalog.equipment, current.weaponTypeId, current.characterId) }))} />
        </div>

        <div className="workspace-column">
          <LumiaMapPanel regions={catalog.regions.map((region) => ({ ...region, ...regionMapPositions[region.id] }))} activeRoute={activeRoute} onResetRoute={() => updateRoute([])}
            onToggleRegion={(regionId) => updateRoute(toggleRouteRegion(activeRoute, regionId, new Set(catalog.regions.map((region) => region.id))))}>
            <CraftableEquipmentPanel candidates={craftable} equipment={catalog.equipment}
              characterId={selectedCharacterId}
              selection={selectedEpicEquipment} weaponTypeId={selectedWeaponTypeId} hasRoute={activeRoute.length > 0}
              droneQuantities={materialPlan.droneQuantities}
              onChange={selectCraftable} onReset={() => { setSelection((current) => ({ ...current, equipment:
                resetChangeableEquipment(current.equipment, catalog, current.characterId) })); }} />
          </LumiaMapPanel>

          <RequiredMaterialsPanel
            tables={materialTables}
            hasSelection={hasSelection}
            onAdjustDrone={(itemId, delta) => { setDroneQuantities((current) => adjustDroneQuantityInMaterialPlan(
              { routeRegionIds, droneQuantities: current }, itemId, delta, materials, availability,
            ).droneQuantities); }}
            error={materialError}
          />

          {activeRoute.length > 0 && materialTables.missing.length > 0 &&
            <p className="route-shortfall-note">현재 경로에 없는 재료는 부족으로 표시됩니다. 재료를 우클릭해 드론 배송을 지정할 수 있습니다.</p>}

          <RouteRecommendationsPanel recommendations={recommendations} regions={catalog.regions}
            hasSelection={hasSelection} activeRoute={activeRoute} includeDroneRoutes={includeDroneRoutes}
            onIncludeDroneRoutesChange={setIncludeDroneRoutes} onSelectRoute={updateRoute} error={routeError} />
        </div>
      </div>
      </div>

      <div id="lumi-panel" role="tabpanel" aria-labelledby="lumi-tab" hidden={activeTab !== 'lumi'}>
        {lumiInitialSelection && <BuildWithLumiPanel data={catalog} initialSelection={lumiInitialSelection}
          routeMakerSelection={selection} onApplyToRouteMaker={setSelection} />}
      </div>

      <footer>Eternal Return 및 관련 게임 자산의 권리는 님블뉴런 등 해당 권리자에게 있습니다. 본 앱은 비공식·비상업적 대학 과제이며 공식 제휴·승인 서비스가 아닙니다.</footer>
    </main>
  );
}
