import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { GameData, EquipmentSlot } from '../domain/models';
import type { SelectionState } from '../domain/selectionState';
import { equipmentSlotLabels, equipmentSlots, epicEquipmentOptions } from '../domain/equipmentSelection';
import { equipmentForCharacter } from '../domain/specialEquipment';
import { lateEquipmentOptions, traitGroups } from '../domain/buildSelections';
import { calculateLumiStats } from '../domain/lumiStats';
import { lumiStatColumns, summarizeLumiStats, type LumiStatDisplay } from '../domain/lumiStatSummary';
import { adjustLumiLevel, copyBuildSelection, duplicateEquipmentEffects, hasLumiBuildChanges, importLumiLateSet,
  importRouteMakerBuild, previewLumiEquipment, selectLumiEquipment, selectLumiLateEquipment,
  startLumiDraft } from '../domain/lumiBuild';
import { EquipmentDropdown } from './EquipmentDropdown';
import { sendLumiMessage, type LumiMessage } from '../lumi/chatClient';
import { LumiFormattedMessage, shouldSubmitChatOnEnter } from '../lumi/chatPresentation';
import { resolveLumiApproval, type PendingLumiProposal } from '../lumi/dialogueApproval';

interface Props {
  data: GameData;
  initialSelection: SelectionState;
  routeMakerSelection: SelectionState;
  onApplyToRouteMaker?: (selection: SelectionState) => void;
}

export function LumiStatTable({ rows, label }: { rows: LumiStatDisplay[]; label: string }) {
  return <div className="lumi-stat-grid" role="group" aria-label={label}>
    {lumiStatColumns.map((column, index) => <div className="lumi-stat-column" key={index}>
      {column.map((key) => {
        const row = rows.find((entry) => entry.key === key)!;
        return <div className="lumi-stat-row" key={key}>
          <span className="lumi-stat-label">{row.label}{key === 'hpRegen' && <small> · 0.5초당</small>}</span>
          <span className="lumi-stat-value">{row.tokens.map((part, at) => <span key={at}>
            {part.text}{part.delta && <span className={`lumi-stat-delta lumi-stat-delta--${part.direction}`}> {part.delta}</span>}
          </span>)}</span>
        </div>;
      })}
    </div>)}
  </div>;
}

const percent = (value: number) => `${new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 }).format(value)}%`;
export const lumiGreeting = [
  '안녕하세요, 연구원님! 빌드를 함께 살펴보는 루미예요. 이런 질문부터 해보세요.',
  '• 현재 빌드 능력치를 알려줘',
  '• 머리 장비를 추천하고 현재 장비와 비교해줘',
  '• LUMI 시험 빌드의 머리를 여우 가면으로 바꿔줘',
  '• 실험체 레벨을 10으로 해줘',
  '• 지금 장비의 제작 재료와 추천 경로를 알려줘',
  'Route Maker 적용은 제안을 확인한 뒤 대화에서 승인할 때만 할게요.',
].join('\n');

export function BuildWithLumiPanel({ data, initialSelection, routeMakerSelection, onApplyToRouteMaker }: Props) {
  const [draft, setDraft] = useState(() => startLumiDraft(initialSelection));
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<LumiMessage[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState('');
  const [pendingProposal, setPendingProposal] = useState<PendingLumiProposal | null>(null);
  const sending = useRef(false);
  const messageList = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (messageList.current) messageList.current.scrollTop = messageList.current.scrollHeight;
  }, [messages, chatBusy]);
  const selection = draft.selection;
  const reference = draft.importedSelection;
  const trialEquipment = previewLumiEquipment(draft, data);
  const equipmentById = new Map(data.equipment.map((item) => [item.id, item]));
  const character = data.characters.find((entry) => entry.id === reference.characterId);
  const weaponName = data.weaponTypes.find((entry) => entry.id === reference.weaponTypeId)?.ko ?? '선택 안 함';
  const tacticalName = data.tacticalSkills.find((entry) => entry.id === reference.tacticalSkillId)?.name ?? '선택 안 함';
  const traits = reference.traits;
  const traitName = (id: number | null) => data.traits.find((entry) => entry.id === id)?.name;
  const groupName = (id: typeof traits.primaryGroup) => traitGroups.find((group) => group.id === id)?.name ?? '선택 안 함';
  const primary = [traits.core, traits.primarySub1, traits.primarySub2].map(traitName).filter(Boolean).join(' · ');
  const secondary = [traits.secondarySub1, traits.secondarySub2].map(traitName).filter(Boolean).join(' · ');
  const duplicates = duplicateEquipmentEffects(trialEquipment, data.equipment);
  const referenceStats = calculateLumiStats(data, reference.characterId, reference.weaponTypeId,
    reference.equipment, draft.characterLevel, draft.masteryLevel);
  const trialStats = calculateLumiStats(data, selection.characterId, selection.weaponTypeId,
    trialEquipment, draft.characterLevel, draft.masteryLevel);
  const mastery = character?.weaponMasteryBonuses?.find((entry) => entry.weaponTypeId === reference.weaponTypeId);
  const masterySpeed = referenceStats.find((line) => line.key === 'attackSpeed')
    ?.parts.find((part) => part.label === '무기 숙련도 증가')?.value;
  const isBasicMastery = mastery?.perLevel.basicAttackAmpRatio !== undefined;
  const ampLabel = isBasicMastery ? '기본 공격 증폭률' : '스킬 증폭률';
  const ampValue = referenceStats.find((line) => line.key === (isBasicMastery ? 'basicAttackAmpRatio' : 'skillAmpMasteryRatio'))?.knownSum;

  function reimport() {
    if (hasLumiBuildChanges(draft) && !window.confirm('Build with LUMI에서 변경한 빌드를 Route Maker 빌드로 덮어쓸까요?')) return;
    setDraft((current) => importRouteMakerBuild(current, routeMakerSelection));
  }

  function stepLevel(field: 'characterLevel' | 'masteryLevel', delta: number) {
    setDraft((current) => adjustLumiLevel(current, field, delta));
  }

  async function sendChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = chatInput.trim();
    if (!question || sending.current) return;
    const prior = messages;
    const approval = resolveLumiApproval(question, pendingProposal, data, routeMakerSelection, draft);
    if (approval.handled) {
      setChatInput('');
      setPendingProposal(approval.pending);
      if (approval.draft) setDraft(approval.draft);
      if (approval.routeSelection) {
        if (onApplyToRouteMaker) onApplyToRouteMaker(approval.routeSelection);
        else { setMessages([...prior, { role: 'user' as const, text: question }, { role: 'model' as const, text: 'Route Maker 적용 기능을 사용할 수 없어요.' }].slice(-12)); return; }
      }
      setMessages([...prior, { role: 'user' as const, text: question }, { role: 'model' as const, text: approval.answer }].slice(-12));
      return;
    }
    sending.current = true;
    const snapshot = draft;
    const routeSnapshot = copyBuildSelection(routeMakerSelection);
    setChatInput('');
    setChatError('');
    setPendingProposal(null);
    setMessages([...prior, { role: 'user', text: question }]);
    setChatBusy(true);
    try {
      const result = await sendLumiMessage(question, prior, data, snapshot);
      setMessages((current) => [...current, { role: 'model' as const, text: result.answer }].slice(-12));
      if (result.draft) setDraft(result.draft);
      if (result.proposal) {
        setPendingProposal({ proposal: result.proposal, routeSnapshot, draftSnapshot: snapshot });
      }
    } catch (error) {
      setMessages(prior);
      setChatError(error instanceof Error ? error.message : '루미 응답을 받지 못했습니다.');
    } finally { sending.current = false; setChatBusy(false); }
  }

  function handleChatKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!shouldSubmitChatOnEnter({ key: event.key, shiftKey: event.shiftKey,
      isComposing: event.nativeEvent.isComposing, keyCode: event.keyCode })) return;
    event.preventDefault();
    if (!sending.current && chatInput.trim()) event.currentTarget.form?.requestSubmit();
  }

  function lateDropdown(slot: EquipmentSlot) {
    const options = lateEquipmentOptions(data.equipment, slot, selection.weaponTypeId, selection.characterId);
    const locked = !!equipmentById.get(selection.equipment[slot] ?? '')?.usage?.lockedSlot;
    return <div className="lumi-late-control" key={slot}>
      <EquipmentDropdown label={equipmentSlotLabels[slot]} value={draft.lateTrial[slot]}
        selectedItem={equipmentById.get(draft.lateTrial[slot] ?? '')}
        direct={options.map((item) => ({ item }))} directLabel={null} groupByRarity
        disabled={locked || slot === 'weapon' && selection.weaponTypeId === null}
        onChange={(id) => setDraft((current) => selectLumiLateEquipment(current, slot, id, data))} />
      <label className="lumi-late-toggle"><input type="checkbox" checked={draft.lateEnabled[slot] && !!draft.lateTrial[slot]}
        disabled={locked || !draft.lateTrial[slot]} onChange={(event) => setDraft((current) => ({ ...current,
          lateEnabled: { ...current.lateEnabled, [slot]: event.target.checked } }))} /> 적용</label>
    </div>;
  }

  return <div className="lumi-workspace">
    <div className="lumi-left">
      <section className="panel lumi-build-panel" aria-labelledby="lumi-build-title">
        <div className="section-heading section-heading-with-action"><h2 id="lumi-build-title">현재 빌드와 능력치</h2>
          <button type="button" className="reset-button" onClick={reimport}>Route Maker 빌드 가져오기</button>
        </div>
        <div className="lumi-build-summary">
          <span><strong>실험체</strong> {character?.name ?? '선택 안 함'}</span>
          <span><strong>무기</strong> {weaponName}</span>
          <span><strong>전술 스킬</strong> {tacticalName}</span>
          <span><strong>주특성</strong> {groupName(traits.primaryGroup)}{primary ? ` · ${primary}` : ''}</span>
          <span><strong>부특성</strong> {groupName(traits.secondaryGroup)}{secondary ? ` · ${secondary}` : ''}</span>
        </div>
        <div className="lumi-equipment-summary" aria-label="기준 영웅 장비">
          {equipmentSlots.map((slot) => {
            const item = equipmentById.get(reference.equipment[slot] ?? '');
            return <span key={slot} className="lumi-summary-item"><small>{equipmentSlotLabels[slot]}</small>
              <strong className={item ? `rarity-${item.rarity}` : ''}>{item?.name ?? '선택 안 함'}</strong></span>;
          })}
        </div>
        <div className="lumi-level-controls">
          {([['characterLevel', '실험체 레벨'], ['masteryLevel', '무기 숙련도 레벨']] as const).map(([field, label]) =>
            <div key={field} className="lumi-level-control"><span>{label}</span>
              <button type="button" aria-label={`${label} 감소`} disabled={draft[field] <= 1} onClick={() => stepLevel(field, -1)}>−</button>
              <output aria-label={label}>{draft[field]}</output>
              <button type="button" aria-label={`${label} 증가`} disabled={draft[field] >= 20} onClick={() => stepLevel(field, 1)}>+</button>
            </div>)}
        </div>
        <div className="lumi-mastery-effects" aria-label="무기 숙련도 효과">
          <div><span>공격 속도 증가율</span><strong>{masterySpeed == null ? '계산 확인 필요' : percent(masterySpeed)}</strong></div>
          <div><span>{ampLabel}</span><strong>{ampValue == null ? '계산 확인 필요' : percent(ampValue)}</strong></div>
        </div>
        <LumiStatTable rows={summarizeLumiStats(referenceStats)} label="기준 빌드 능력치" />
        <p className="lumi-stats-note">확인된 기본·장비 수치 기준 · 패시브·고유 효과·모드 보정 제외
          {!isBasicMastery && ampValue != null && ampValue !== 0 && ' · 숙련도 스킬 증폭률은 고정 스킬 증폭과 별도'}</p>
      </section>

      <section className="panel lumi-controls-panel" aria-labelledby="lumi-controls-title">
        <div className="section-heading"><h2 id="lumi-controls-title">빌드 시험</h2></div>
        <h3>영웅 장비</h3>
        <div className="lumi-equipment-controls">
          {equipmentSlots.map((slot) => {
            const options = epicEquipmentOptions(data.equipment, slot, selection.weaponTypeId, selection.characterId);
            const fixed = equipmentForCharacter(data.equipment, selection.characterId, slot)
              .some((item) => item.usage?.autoSelect && item.usage.lockedSlot);
            const passiveVariant = options.some((item) => item.usage?.variantGroup);
            return <EquipmentDropdown key={slot} label={equipmentSlotLabels[slot]} value={selection.equipment[slot]}
              selectedItem={equipmentById.get(selection.equipment[slot] ?? '')}
              direct={options.map((item) => ({ item }))} directLabel={null}
              disabled={fixed || slot === 'weapon' && selection.weaponTypeId === null}
              allowClear={!passiveVariant}
              onChange={(id) => setDraft((current) => selectLumiEquipment(current, slot, id, data))} />;
          })}
        </div>
        <div className="lumi-late-heading"><h3>후반 장비 교체</h3>
          <div className="lumi-late-import"><label htmlFor="lumi-late-set">Route Maker 세트</label>
            <select id="lumi-late-set" value={draft.lateImportIndex} onChange={(event) => setDraft((current) => ({ ...current,
              lateImportIndex: Number(event.target.value) }))}>
              {routeMakerSelection.lateEquipment.map((_, index) => <option key={index} value={index}>세트 {index + 1}</option>)}
            </select><button type="button" className="reset-button" onClick={() => setDraft((current) => importLumiLateSet(current, routeMakerSelection, data))}>불러오기</button>
          </div>
        </div>
        <div className="lumi-late-controls">{equipmentSlots.map(lateDropdown)}</div>
        {duplicates.map((entry) => <p key={entry.family} className="lumi-duplicate-warning" role="status">
          {entry.family} 계열 효과 중복: {entry.names.join(' · ')}
        </p>)}
        <LumiStatTable rows={summarizeLumiStats(trialStats, referenceStats)} label="시험 빌드 능력치" />
      </section>
    </div>
    <aside className="panel lumi-conversation-space" aria-labelledby="lumi-conversation-title">
      <div className="section-heading"><h2 id="lumi-conversation-title">Build with LUMI</h2></div>
      <div className="lumi-chat-messages" ref={messageList} role="log" aria-label="루미 대화" aria-live="polite">
        <div className="lumi-chat-message lumi-chat-message--model"><strong>루미</strong>
          <span>{lumiGreeting}</span></div>
        {messages.map((message, index) => <div key={index} className={`lumi-chat-message lumi-chat-message--${message.role}`}>
          <strong>{message.role === 'user' ? '나' : '루미'}</strong>
          {message.role === 'model' ? <LumiFormattedMessage text={message.text} /> : <span>{message.text}</span>}
        </div>)}
      </div>
      {chatBusy && <p role="status">루미가 확인 중입니다…</p>}
      {chatError && <p role="alert" className="error">{chatError}</p>}
      <form className="lumi-chat-form" onSubmit={sendChat}>
        <label htmlFor="lumi-chat-input">루미에게 질문</label>
        <textarea id="lumi-chat-input" value={chatInput} maxLength={1000} rows={3}
          onChange={(event) => setChatInput(event.target.value)} onKeyDown={handleChatKeyDown} disabled={chatBusy}
          placeholder="현재 빌드에 대해 물어보세요" />
        <button type="submit" disabled={chatBusy || !chatInput.trim()}>전송</button>
      </form>
    </aside>
  </div>;
}
