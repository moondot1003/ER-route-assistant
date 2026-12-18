import { useRef, type KeyboardEvent } from 'react';

export type WorkspaceTab = 'route-maker' | 'lumi';

interface Props {
  activeTab: WorkspaceTab;
  onChange: (tab: WorkspaceTab) => void;
}

const tabs: { id: WorkspaceTab; label: string; panelId: string }[] = [
  { id: 'route-maker', label: 'Route Maker', panelId: 'route-maker-panel' },
  { id: 'lumi', label: 'Build with LUMI', panelId: 'lumi-panel' },
];

export function nextWorkspaceTab(current: WorkspaceTab, key: string): WorkspaceTab | null {
  if (key === 'Home') return 'route-maker';
  if (key === 'End') return 'lumi';
  if (key === 'ArrowRight' || key === 'ArrowLeft') return current === 'route-maker' ? 'lumi' : 'route-maker';
  return null;
}

export function WorkspaceTabs({ activeTab, onChange }: Props) {
  const routeMakerRef = useRef<HTMLButtonElement>(null);
  const lumiRef = useRef<HTMLButtonElement>(null);

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: WorkspaceTab) {
    const next = nextWorkspaceTab(current, event.key);
    if (!next) return;
    event.preventDefault();
    onChange(next);
    (next === 'route-maker' ? routeMakerRef : lumiRef).current?.focus();
  }

  return <header className="hero workspace-header">
    <h1 className="workspace-title">Eternal Return - 아글라이아 연구수첩</h1>
    <div className="workspace-tabs" role="tablist" aria-label="작업 화면">
      {tabs.map((tab) => <button key={tab.id} ref={tab.id === 'route-maker' ? routeMakerRef : lumiRef}
        id={`${tab.id}-tab`} type="button" role="tab" aria-selected={activeTab === tab.id}
        aria-controls={tab.panelId} tabIndex={activeTab === tab.id ? 0 : -1}
        className={`workspace-tab${activeTab === tab.id ? ' workspace-tab--active' : ''}`}
        onClick={() => onChange(tab.id)} onKeyDown={(event) => handleKeyDown(event, tab.id)}>
        {tab.label}
      </button>)}
    </div>
  </header>;
}
