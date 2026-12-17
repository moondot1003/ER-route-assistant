import type { TacticalSkill } from '../domain/models';

interface Props { skills: readonly TacticalSkill[]; value: number | null; onChange: (id: number | null) => void }

export function TacticalSkillSelector({ skills, value, onChange }: Props) {
  return <label className="field">
    <span className="field-label">전술 스킬</span>
    <select value={value ?? ''} disabled={skills.length === 0}
      onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}>
      <option value="">선택 안 함</option>
      {skills.map((skill) => <option key={skill.id} value={skill.id}>{skill.name}</option>)}
    </select>
  </label>;
}
