import { useEffect, useMemo, useState } from 'react';
import { localSnapshotProvider, officialApiProvider } from './data/catalogRepository';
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
import { adjustDroneQuantityInMaterialPlan, deriveMaterialTables, designateCandidateDroneMaterial, reconcileMaterialPlan, setMaterialPlanRoute } from './domain/materialPlan';
import { findCraftableEquipment } from './domain/craftableEquipment';
import type { EquipmentSlot } from './domain/models';
import { recommendRoutes } from './domain/routeRecommendations';
import { RouteRecommendationsPanel } from './components/RouteRecommendationsPanel';
import { regionMapPositions } from './data/regionMapPositions';
import { toggleRouteRegion } from './domain/activeRoute';
import { changeCharacterSelection, changeWeaponSelection, emptySelectionState, resetSurvivorSelection } from './domain/selectionState';
import { applyCharacterEquipmentRules, resetChangeableEquipment } from './domain/specialEquipment';

const emptyAvailability = new Map<string, ReadonlySet<string>>();

export default function App() {
  const [catalog, setCatalog] = useState<GameData | null>(null);
  const [selection, setSelection] = useState(emptySelectionState);
  const { characterId: selectedCharacterId, weaponTypeId: selectedWeaponTypeId, equipment: selectedEpicEquipment } = selection;
  const [activeRoute, setActiveRoute] = useState<string[]>([]);
  const [droneQuantities, setDroneQuantities] = useState<Record<string, number>>({});
  const [includeDroneRoutes, setIncludeDroneRoutes] = useState(true);
  const [error, setError] = useState('');
  const [apiState, setApiState] = useState<'loading' | 'official' | 'fallback'>('loading');
  const [apiMessage, setApiMessage] = useState('');
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    let active = true;
    setApiState('loading');
    setCatalog(null);
    officialApiProvider.loadGameData().then((loaded) => {
      if (!active) return;
      setCatalog(loaded);
      setApiState('official');
      setApiMessage('');
      setSelection(emptySelectionState());
      setActiveRoute([]);
      setDroneQuantities({});
    }).catch((cause: unknown) => {
      if (!active) return;
      setApiMessage(cause instanceof Error ? cause.message : '공식 API를 불러오지 못했습니다.');
      localSnapshotProvider.loadGameData().then((loaded) => {
        if (!active) return;
        setCatalog(loaded);
        setApiState('fallback');
        setSelection(emptySelectionState());
        setActiveRoute([]);
        setDroneQuantities({});
      }).catch((fallbackCause: unknown) => {
        if (active) setError(fallbackCause instanceof Error ? fallbackCause.message : '데이터를 불러오지 못했습니다.');
      });
    });
    return () => { active = false; };
  }, [retryToken]);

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
      return catalog ? { ...changed, equipment: applyCharacterEquipmentRules(changed.equipment, catalog, characterId) } : changed;
    });
  }

  function selectWeaponType(weaponTypeId: WeaponTypeId | null) {
    if (weaponTypeId !== null && (!catalog?.weaponTypes.some((type) => type.id === weaponTypeId) ||
      !character?.supportedWeaponTypes.includes(weaponTypeId))) return;
    setSelection((current) => {
      const changed = changeWeaponSelection(current, weaponTypeId);
      return catalog ? { ...changed, equipment: applyCharacterEquipmentRules(changed.equipment, catalog, changed.characterId) } : changed;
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

  return (
    <main className="app-shell">
      <header className="hero">
        <h1 className="brand"><span className="brand-mark">ER</span><span>ER-route-assistant</span></h1>
        <p className="hero-subtitle">아글라이아 연구노트 · 이터널 리턴 루트 메이커</p>
      </header>

      <div className="disclaimer" role="note">
        <strong>데이터 출처</strong>
        {apiState === 'official' && <span>공식 API 조회 결과입니다. 제작 결과 수량·시작 장비·채집 및 드론 규칙은 기존 확인 자료를 사용합니다. 지역 아이템은 획득 가능 여부만 반영합니다. 한국어 이름을 확인할 수 없어 제외된 아이템: {catalog.metadata.excludedOfficialItems ?? 0}개.</span>}
        {apiState === 'fallback' && <span role="alert">공식 API 조회 실패 ({apiMessage}). 기존 로컬 스냅샷의 시연용 실험체와 수집 자료를 사용 중이며 최신 공식 데이터가 아닙니다.</span>}
        {apiState === 'loading' && <span>공식 API를 다시 조회하는 중…</span>}
        {apiState !== 'loading' && <button className="reset-button" type="button" onClick={() => setRetryToken((value) => value + 1)}>공식 데이터 다시 조회</button>}
      </div>

      <div className="workspace-grid">
        <div className="workspace-column">
          <section className="panel selection-panel" aria-labelledby="selection-title">
            <div className="section-heading section-heading-with-action">
              <div><span className="eyebrow">01 / SURVIVORS</span><h2 id="selection-title">실험체 및 무기 유형 선택</h2></div>
              <button className="reset-button" type="button" onClick={() => setSelection(resetSurvivorSelection())}>초기화</button>
            </div>
            <div className="form-grid">
              <CharacterSelector characters={catalog.characters} value={selectedCharacterId} onChange={selectCharacter} />
              <WeaponTypeSelector supportedTypes={character?.supportedWeaponTypes ?? []} value={selectedWeaponTypeId} onChange={selectWeaponType} />
            </div>
            <p className="selection-summary">{character ? `${character.name} · ${selectedType?.ko ?? '무기 유형 선택 안 함'}` : '실험체 선택 안 함'}</p>
            {catalog.metadata.source === 'official-api' && selectedWeaponTypeId &&
              !catalog.startingInventory.commonWeaponByType[selectedWeaponTypeId] &&
              !catalog.equipment.some((item) => item.weaponTypeId === selectedWeaponTypeId && item.usage?.ownerCharacterId === selectedCharacterId && item.usage.providedByPassive) &&
              <p className="route-shortfall-note">이 무기 유형의 시작 장비가 확인되지 않아 제작 재료와 루트를 계산할 수 없습니다.</p>}
          </section>

          <EquipmentSelectionPanel
            equipment={catalog.equipment}
            characterId={selectedCharacterId}
            weaponTypeId={selectedWeaponTypeId}
            selection={selectedEpicEquipment}
            onChange={(slot, itemId) => setSelection((current) => ({ ...current, equipment:
              selectEpicEquipment(current.equipment, slot, itemId, current.weaponTypeId, catalog.equipment, current.characterId) }))}
            onReset={() => setSelection((current) => ({ ...current, equipment:
              resetChangeableEquipment(current.equipment, catalog, current.characterId) }))}
          />

          <section className="panel placeholder-panel" aria-labelledby="build-ups-title">
            <div className="section-heading"><span className="eyebrow">05 / BUILD-UPS</span><h2 id="build-ups-title">전설 장비 교체 계획</h2></div>
          </section>
        </div>

        <div className="workspace-column">
          <LumiaMapPanel regions={catalog.regions.map((region) => ({ ...region, ...regionMapPositions[region.id] }))} activeRoute={activeRoute} onResetRoute={() => updateRoute([])}
            onToggleRegion={(regionId) => updateRoute(toggleRouteRegion(activeRoute, regionId, new Set(catalog.regions.map((region) => region.id))))}>
            <CraftableEquipmentPanel candidates={craftable} equipment={catalog.equipment}
              characterId={selectedCharacterId}
              selection={selectedEpicEquipment} weaponTypeId={selectedWeaponTypeId} hasRoute={activeRoute.length > 0}
              droneQuantities={materialPlan.droneQuantities}
              onChange={selectCraftable} onReset={() => setSelection((current) => ({ ...current, equipment:
                resetChangeableEquipment(current.equipment, catalog, current.characterId) }))} />
          </LumiaMapPanel>

          <RequiredMaterialsPanel
            tables={materialTables}
            hasSelection={hasSelection}
            onAdjustDrone={(itemId, delta) => setDroneQuantities((current) => adjustDroneQuantityInMaterialPlan(
              { routeRegionIds, droneQuantities: current }, itemId, delta, materials, availability,
            ).droneQuantities)}
            error={materialError}
          />

          {activeRoute.length > 0 && materialTables.missing.length > 0 &&
            <p className="route-shortfall-note">현재 경로에 없는 재료는 부족으로 표시됩니다. 재료를 우클릭해 드론 배송을 지정할 수 있습니다.</p>}

          <RouteRecommendationsPanel recommendations={recommendations} regions={catalog.regions}
            hasSelection={hasSelection} activeRoute={activeRoute} includeDroneRoutes={includeDroneRoutes}
            onIncludeDroneRoutesChange={setIncludeDroneRoutes} onSelectRoute={updateRoute} error={routeError} />
        </div>
      </div>

      <footer>Eternal Return 및 관련 게임 자산의 권리는 님블뉴런 등 해당 권리자에게 있습니다. 본 앱은 비공식·비상업적 대학 과제이며 공식 제휴·승인 서비스가 아닙니다.</footer>
    </main>
  );
}
