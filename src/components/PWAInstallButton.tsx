import React, { useEffect, useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { isNativeAndroidApp, resolveApiUrl } from '../services/apiClient';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card' | 'login-banner';
}

interface ApkInfo {
  available: boolean;
  fileName?: string;
  sizeLabel?: string;
  downloadUrl?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [apkInfo, setApkInfo] = useState<ApkInfo | null>(null);
  const nativeApp = isNativeAndroidApp();

  useEffect(() => {
    if (nativeApp) return;
    let active = true;
    fetch(resolveApiUrl('/api/android/apk/info'))
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ApkInfo | null) => {
        if (active && data?.available) {
          setApkInfo(data);
        }
      })
      .catch(() => {
        // ignore
      });
    return () => {
      active = false;
    };
  }, [nativeApp]);

  if (nativeApp) {
    if (variant === 'card') {
      return (
        <div className="fintech-card p-4 flex items-center gap-3 bg-emerald-50/70 border-emerald-200">
          <div className="w-9 h-9 rounded-xl bg-emeraldDeep text-white flex items-center justify-center shrink-0">
            <i className="fab fa-android text-lg" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-emerald-950">AuditaObra Android Nativo ✓</div>
            <p className="text-[10.5px] text-emerald-800">
              Executando o pacote nativo br.com.auditaobra.app no dispositivo.
            </p>
          </div>
        </div>
      );
    }
    return null;
  }

  if (variant === 'login-banner') {
    if (!apkInfo?.available && !isInstallable) return null;
    return (
      <div className="mt-3 p-3 rounded-2xl bg-white border border-emerald-200/80 shadow-sm flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-slateDark text-emerald-400 flex items-center justify-center text-sm shrink-0">
            <i className="fab fa-android" />
          </div>
          <div className="min-w-0">
            <div className="text-[11.5px] font-bold text-slate-900 truncate">
              Aplicativo Android (.APK)
            </div>
            <div className="text-[10px] text-slate-500 truncate">
              {apkInfo?.available
                ? `Pronto para instalar no celular (${apkInfo.sizeLabel})`
                : 'Instale direto no seu Android'}
            </div>
          </div>
        </div>

        {apkInfo?.available ? (
          <a
            href={resolveApiUrl(apkInfo.downloadUrl || '/api/android/apk/download')}
            download={apkInfo.fileName || 'AuditaObra-Android.apk'}
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-emeraldBrand to-emeraldDeep text-white text-[11px] font-bold flex items-center gap-1.5 shrink-0 shadow-sm no-underline"
          >
            <i className="fas fa-download text-[10px]" />
            <span>Baixar APK</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={install}
            className="px-3 py-1.5 rounded-xl bg-emeraldDeep text-white text-[11px] font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <i className="fas fa-download text-[10px]" />
            <span>Instalar</span>
          </button>
        )}
      </div>
    );
  }

  if (isInstalled && variant === 'compact') {
    return null;
  }

  if (variant === 'card') {
    return (
      <>
        <div className="fintech-card p-4 space-y-2.5 border-emerald-200/80 bg-gradient-to-br from-white to-emerald-50/40">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-slateDark text-emerald-400 flex items-center justify-center text-sm shrink-0">
                <i className="fab fa-android" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display font-bold text-xs text-slate-900">
                  Aplicativo Android &amp; Mobile
                </h3>
                <p className="text-[10px] text-slate-500">
                  Baixe o APK oficial ou instale direto pelo navegador
                </p>
              </div>
            </div>
            <span className="font-mono text-[9px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emeraldDeep border border-emerald-200 shrink-0">
              {apkInfo?.available ? `APK • ${apkInfo.sizeLabel}` : 'App Mobile'}
            </span>
          </div>

          {apkInfo?.available && (
            <a
              href={resolveApiUrl(apkInfo.downloadUrl || '/api/android/apk/download')}
              download={apkInfo.fileName || 'AuditaObra-Android.apk'}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emeraldBrand to-emeraldDeep text-white font-bold text-xs shadow-sm flex items-center justify-center gap-2 no-underline"
            >
              <i className="fab fa-android text-sm" />
              <span>Baixar APK para Android ({apkInfo.sizeLabel})</span>
            </a>
          )}

          {!isInstalled &&
            (isInstallable ? (
              <button
                type="button"
                onClick={install}
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-tealDeep text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <i className="fas fa-download text-emerald-400" />
                <span>Instalar App Rápido (PWA)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowGuide(true)}
                className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <i className="fas fa-mobile-screen-button text-emeraldDeep" />
                <span>{isIOS ? 'Como Instalar no iPhone / iPad' : 'Instruções de Instalação'}</span>
              </button>
            ))}
        </div>

        {showGuide && (
          <div className="sheet-backdrop" onClick={() => setShowGuide(false)}>
            <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
              <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-3" />
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display font-bold text-base text-slate-900">
                  {isIOS ? 'Instalar no iPhone / iPad' : 'Instalar APK no Android'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
                >
                  <i className="fas fa-xmark" />
                </button>
              </div>
              {isIOS ? (
                <ol className="space-y-2 text-xs text-slate-700 mb-4 list-decimal pl-4">
                  <li>
                    Toque no botão <strong>Compartilhar</strong> na barra do Safari.
                  </li>
                  <li>
                    Role até encontrar <strong>Adicionar à Tela de Início</strong>.
                  </li>
                  <li>
                    Toque em <strong>Adicionar</strong> para abrir como aplicativo.
                  </li>
                </ol>
              ) : (
                <ol className="space-y-2 text-xs text-slate-700 mb-4 list-decimal pl-4">
                  <li>
                    Toque em <strong>Baixar APK para Android</strong> acima para salvar o arquivo{' '}
                    <code>AuditaObra-Android.apk</code>.
                  </li>
                  <li>
                    Abra o arquivo baixado no seu celular e autorize{' '}
                    <strong>Instalar apps desconhecidos</strong> (se solicitado pelo Android).
                  </li>
                  <li>
                    Você também pode instalar via Chrome tocando no menu <strong>⋮ → Instalar aplicativo</strong>.
                  </li>
                </ol>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full py-2.5 rounded-xl bg-emeraldDeep text-white font-bold text-xs cursor-pointer"
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (apkInfo?.available) {
    return (
      <a
        href={resolveApiUrl(apkInfo.downloadUrl || '/api/android/apk/download')}
        download={apkInfo.fileName || 'AuditaObra-Android.apk'}
        title="Baixar APK Android"
        className="px-2 py-1 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold flex items-center gap-1 shadow-sm no-underline transition"
      >
        <i className="fab fa-android text-[10px]" />
        <span>APK</span>
      </a>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        title="Instalar AuditaObra como App"
        className="px-2 py-1 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold flex items-center gap-1 shadow-sm cursor-pointer transition"
      >
        <i className="fas fa-download text-[9px]" />
        <span>Instalar</span>
      </button>
    );
  }

  return null;
};
