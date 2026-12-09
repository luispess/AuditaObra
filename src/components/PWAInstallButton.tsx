import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="pwa-install-btn"
        title="Instalar Copiloto IA como App"
      >
        <i className="fas fa-download" />
        <span>Instalar App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="pwa-install-btn"
          title="Instalar no iPhone/iPad"
        >
          <i className="fas fa-mobile-alt" />
          <span>Instalar</span>
        </button>

        {showIOSGuide && (
          <div className="modal-overlay active" onClick={() => setShowIOSGuide(false)}>
            <div className="modal-content" onClick={(e) => e.stopPropagation()}>
              <div className="modal-icon">
                <i className="fas fa-mobile-alt" />
              </div>
              <h2>Instalar no iPhone / iPad</h2>
              <p>
                1. Toque no botão <strong>Compartilhar</strong> na barra do Safari.
                <br />
                2. Role para baixo e toque em <strong>Adicionar à Tela de Início</strong>.
              </p>
              <button type="button" className="btn-close" onClick={() => setShowIOSGuide(false)}>
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
