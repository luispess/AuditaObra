import React from 'react';
import { TabId } from '../types/copiloto';

interface BottomNavProps {
  activeTab: TabId;
  pendingAlertsCount: number;
  onSelectTab: (tab: TabId) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  pendingAlertsCount,
  onSelectTab,
}) => {
  return (
    <nav className="bottom-nav" aria-label="Navegação principal">
      <button
        type="button"
        id="nav-inicio"
        className={`nav-btn ${activeTab === 'dashboard' ? 'active' : ''}`}
        onClick={() => onSelectTab('dashboard')}
      >
        <i className="fas fa-chart-pie" />
        <span>Início</span>
      </button>

      <button
        type="button"
        id="nav-recibos"
        className={`nav-btn ${activeTab === 'recibo' ? 'active' : ''}`}
        onClick={() => onSelectTab('recibo')}
      >
        <i className="fas fa-vault" />
        <span>Recibos</span>
      </button>

      <button
        type="button"
        id="nav-auditar"
        className={`nav-center-wrap ${activeTab === 'auditar' ? 'active' : ''}`}
        onClick={() => onSelectTab('auditar')}
      >
        <div className="nav-center-fab">
          <i className="fas fa-shield-halved" />
          {pendingAlertsCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-rose-500 text-white font-mono text-[10px] font-bold flex items-center justify-center border-2 border-[#F1F5F9] shadow">
              {pendingAlertsCount}
            </span>
          )}
        </div>
        <span className="nav-center-label">Auditar</span>
      </button>

      <button
        type="button"
        id="nav-assistente"
        className={`nav-btn ${activeTab === 'assistente' ? 'active' : ''}`}
        onClick={() => onSelectTab('assistente')}
      >
        <i className="fas fa-wand-magic-sparkles" />
        <span>Assistente</span>
      </button>

      <button
        type="button"
        id="nav-conquistas"
        className={`nav-btn ${activeTab === 'conquistas' ? 'active' : ''}`}
        onClick={() => onSelectTab('conquistas')}
      >
        <i className="fas fa-trophy" />
        <span>Conquistas</span>
      </button>
    </nav>
  );
};
