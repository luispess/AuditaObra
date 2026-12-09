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
  const isGreenNav = activeTab === 'auditar' || activeTab === 'assistente' || activeTab === 'conquistas' || activeTab === 'perfil';

  return (
    <nav className={`bottom-nav ${isGreenNav ? 'bottom-nav-flat' : 'bottom-nav-rounded'}`} aria-label="Navegação principal">
      <button
        type="button"
        className={`nav-item ${activeTab === 'dashboard' ? 'active-primary' : ''}`}
        onClick={() => onSelectTab('dashboard')}
      >
        <i className="fas fa-home" />
        <span>Início</span>
      </button>

      <button
        type="button"
        className={`nav-item ${activeTab === 'recibo' ? 'active-primary' : ''}`}
        onClick={() => onSelectTab('recibo')}
      >
        <i className="fas fa-file-invoice" />
        <span>Recibos</span>
      </button>

      <button
        type="button"
        className={`nav-item ${activeTab === 'auditar' ? 'active-green' : ''}`}
        onClick={() => onSelectTab('auditar')}
      >
        <div className="nav-item-wrapper">
          <i className="fas fa-search" />
          {pendingAlertsCount > 0 && <span className="nav-badge">{pendingAlertsCount}</span>}
        </div>
        <span>Auditar</span>
      </button>

      <button
        type="button"
        className={`nav-item ${activeTab === 'assistente' ? 'active-green' : ''}`}
        onClick={() => onSelectTab('assistente')}
      >
        <i className="fas fa-magic" />
        <span>Assistente</span>
      </button>

      <button
        type="button"
        className={`nav-item ${activeTab === 'conquistas' ? 'active-green' : ''}`}
        onClick={() => onSelectTab('conquistas')}
      >
        <i className="fas fa-trophy" />
        <span>Conquistas</span>
      </button>
    </nav>
  );
};
