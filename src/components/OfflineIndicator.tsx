import React from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="offline-banner" role="status">
      <i className="fas fa-wifi" />
      <span>Modo Offline — Exibindo dados em cache</span>
    </div>
  );
};
