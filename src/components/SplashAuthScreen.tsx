import React, { useEffect, useRef, useState } from 'react';
import { AuthSessionResponse, OtpRequestResponse } from '../types/copiloto';
import { apiRequest } from '../services/apiClient';

interface SplashAuthScreenProps {
  playSplash?: boolean;
  onAuthenticated: (session: AuthSessionResponse) => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type ChannelType = 'whatsapp' | 'email';
type AuthStep = 'identify' | 'otp' | 'success';

function formatPhoneMask(raw: string): string {
  let v = raw.replace(/\D/g, '');
  if (v.length > 11) v = v.slice(0, 11);
  if (v.length > 6) {
    return `(${v.slice(0, 2)}) ${v.slice(2, 7)}-${v.slice(7)}`;
  }
  if (v.length > 2) {
    return `(${v.slice(0, 2)}) ${v.slice(2)}`;
  }
  if (v.length > 0) {
    return `(${v}`;
  }
  return '';
}

export const SplashAuthScreen: React.FC<SplashAuthScreenProps> = ({
  playSplash = true,
  onAuthenticated,
  onNotify,
}) => {
  // Splash states
  const [splashVisible, setSplashVisible] = useState(playSplash);
  const [splashProgress, setSplashProgress] = useState(0);
  const [splashStatusText, setSplashStatusText] = useState('Iniciando auditoria forense...');

  // Auth step states
  const [step, setStep] = useState<AuthStep>('identify');
  const [channel, setChannel] = useState<ChannelType>('whatsapp');
  const [phoneInput, setPhoneInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [nameInput, setNameInput] = useState('');

  const [identifyError, setIdentifyError] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // OTP challenge states
  const [challengeId, setChallengeId] = useState('');
  const [targetDisplay, setTargetDisplay] = useState('');
  const [previewOtpCode, setPreviewOtpCode] = useState<string | undefined>(undefined);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [resendInfo, setResendInfo] = useState<string | null>(null);
  const [verifiedSession, setVerifiedSession] = useState<AuthSessionResponse | null>(null);

  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (!playSplash) {
      setSplashVisible(false);
      return;
    }

    const t1 = window.setTimeout(() => setSplashProgress(100), 100);
    const t2 = window.setTimeout(() => setSplashStatusText('Verificando sessão do dispositivo...'), 1000);
    const t3 = window.setTimeout(() => setSplashVisible(false), 2200);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [playSplash]);

  useEffect(() => {
    if (step === 'otp') {
      const timer = window.setTimeout(() => {
        otpInputRefs.current[0]?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [step]);

  useEffect(() => {
    if (step !== 'success' || !verifiedSession) return;
    const timer = window.setTimeout(() => {
      onAuthenticated(verifiedSession);
    }, 750);
    return () => window.clearTimeout(timer);
  }, [step, verifiedSession, onAuthenticated]);

  const handleSelectChannel = (nextChannel: ChannelType) => {
    setChannel(nextChannel);
    setIdentifyError(null);
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhoneInput(formatPhoneMask(e.target.value));
    if (identifyError) setIdentifyError(null);
  };

  const handleUseDemoContact = () => {
    if (channel === 'whatsapp') {
      setPhoneInput('(11) 98765-4321');
    } else {
      setEmailInput('mariana.silva@copilotoobra.com.br');
    }
    setNameInput('Mariana Silva');
    setIdentifyError(null);
  };

  const requestOtpChallenge = async (isResend = false) => {
    const contactValue = channel === 'whatsapp' ? phoneInput.trim() : emailInput.trim();

    if (channel === 'whatsapp') {
      const rawPhone = phoneInput.replace(/\D/g, '');
      if (rawPhone.length < 10) {
        setIdentifyError('Digite um número de WhatsApp válido com DDD.');
        return;
      }
    } else {
      if (!emailInput.includes('@') || !emailInput.includes('.')) {
        setIdentifyError('Digite um endereço de e-mail válido.');
        return;
      }
    }

    setIdentifyError(null);
    setOtpError(null);
    setResendInfo(null);
    setSubmitting(true);

    try {
      const res = await apiRequest<OtpRequestResponse>('/api/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({
          channel,
          contact: contactValue,
        }),
      });

      setChallengeId(res.challengeId);
      setTargetDisplay(res.contactDisplay);
      setPreviewOtpCode(res.previewOtpCode);
      setOtpDigits(['', '', '', '', '', '']);
      setStep('otp');

      if (isResend) {
        setResendInfo('Novo código de 6 dígitos gerado com sucesso!');
        onNotify?.('Novo código de verificação enviado!', 'info');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Não foi possível enviar o código de acesso.';
      if (isResend) {
        setOtpError(message);
      } else {
        setIdentifyError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpDigitChange = (index: number, rawVal: string) => {
    const clean = rawVal.replace(/\D/g, '').slice(-1);
    const next = [...otpDigits];
    next[index] = clean;
    setOtpDigits(next);
    if (otpError) setOtpError(null);

    if (clean && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      verifyOtpAndEnter();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setOtpDigits(next);
    setOtpError(null);
    const focusIdx = Math.min(pasted.length, 5);
    otpInputRefs.current[focusIdx]?.focus();
  };

  const fillPreviewOtp = () => {
    if (!previewOtpCode || previewOtpCode.length !== 6) return;
    setOtpDigits(previewOtpCode.split(''));
    setOtpError(null);
    otpInputRefs.current[5]?.focus();
  };

  const verifyOtpAndEnter = async () => {
    const code = otpDigits.join('');
    if (code.length < 6) {
      setOtpError('Digite os 6 números do código para continuar.');
      return;
    }

    setOtpError(null);
    setSubmitting(true);

    try {
      const session = await apiRequest<AuthSessionResponse>('/api/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({
          challengeId,
          code,
          name: nameInput.trim(),
        }),
      });

      setVerifiedSession(session);
      setStep('success');
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Falha na validação do código.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBackToIdentify = () => {
    setOtpError(null);
    setResendInfo(null);
    setStep('identify');
  };

  const handleEnterDashboard = () => {
    if (verifiedSession) {
      onAuthenticated(verifiedSession);
    }
  };

  return (
    <>
      {/* 1. SPLASH SCREEN */}
      <section className={`splash-screen ${splashVisible ? '' : 'hidden'}`} aria-hidden={!splashVisible}>
        <div className="splash-top-badge">
          <i className="fas fa-lock" /> Ambiente Protegido • LGPD
        </div>

        <div className="splash-center">
          <div className="mascot-ring">
            <i className="fas fa-robot" />
            <span className="shield-pin">
              <i className="fas fa-shield-alt" />
            </span>
          </div>
          <h1>AuditaObra</h1>
          <p>Seu Copiloto de Obra &amp; Imóvel</p>
        </div>

        <div className="splash-footer">
          <div className="loader-track">
            <div className="loader-fill" style={{ width: `${splashProgress}%` }} />
          </div>
          <div className="splash-status">
            <i className="fas fa-circle-notch fa-spin" />
            <span>{splashStatusText}</span>
          </div>
        </div>
      </section>

      {/* 2. CABEÇALHO DO LOGIN */}
      <header className="splash-login-header">
        <div className="brand-row">
          <div className="brand-avatar">
            <i className="fas fa-robot" />
          </div>
          <div>
            <h2>AuditaObra</h2>
            <p>Seu Copiloto de Obra &amp; Imóvel</p>
          </div>
        </div>
        <div className="security-banner">
          <i className="fas fa-shield-alt" style={{ fontSize: 15 }} />
          <span>
            <strong>Acesso sem senha (OTP):</strong> vincule seu WhatsApp para enviar recibos direto da obra com
            isolamento total de dados.
          </span>
        </div>
      </header>

      {/* 3. CORPO DO LOGIN */}
      <main className="splash-login-body">
        <div>
          {/* ETAPA A: IDENTIFICAÇÃO */}
          {step === 'identify' && (
            <div className="splash-card">
              <h3 className="step-title">Entrar ou Criar Conta</h3>
              <p className="step-subtitle">
                Escolha como deseja receber seu código de acesso rápido de 6 dígitos.
              </p>

              <div className="channel-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={channel === 'whatsapp'}
                  className={`channel-tab ${channel === 'whatsapp' ? 'active' : ''}`}
                  onClick={() => handleSelectChannel('whatsapp')}
                >
                  <i className="fab fa-whatsapp" /> WhatsApp
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={channel === 'email'}
                  className={`channel-tab ${channel === 'email' ? 'active' : ''}`}
                  onClick={() => handleSelectChannel('email')}
                >
                  <i className="far fa-envelope" /> E-mail
                </button>
              </div>

              {channel === 'whatsapp' ? (
                <div className="input-group">
                  <label htmlFor="phone-input">Número do WhatsApp (com DDD)</label>
                  <div className="input-box">
                    <i className="fab fa-whatsapp" />
                    <input
                      id="phone-input"
                      type="tel"
                      placeholder="(11) 98765-4321"
                      maxLength={15}
                      value={phoneInput}
                      onChange={handlePhoneChange}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          requestOtpChallenge(false);
                        }
                      }}
                    />
                  </div>
                </div>
              ) : (
                <div className="input-group">
                  <label htmlFor="email-input">E-mail Profissional</label>
                  <div className="input-box">
                    <i className="far fa-envelope" />
                    <input
                      id="email-input"
                      type="email"
                      placeholder="mariana.silva@copilotoobra.com.br"
                      value={emailInput}
                      onChange={(e) => {
                        setEmailInput(e.target.value);
                        if (identifyError) setIdentifyError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          requestOtpChallenge(false);
                        }
                      }}
                    />
                  </div>
                </div>
              )}

              <div className="input-group">
                <label htmlFor="name-input">Seu Nome ou Escritório (opcional no 1º acesso)</label>
                <div className="input-box">
                  <i className="far fa-user" />
                  <input
                    id="name-input"
                    type="text"
                    placeholder="Ex: Mariana Silva"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        requestOtpChallenge(false);
                      }
                    }}
                  />
                </div>
              </div>

              {identifyError && (
                <p className="splash-error-msg" role="alert">
                  {identifyError}
                </p>
              )}

              <button
                type="button"
                className="splash-btn-primary"
                disabled={submitting}
                onClick={() => requestOtpChallenge(false)}
              >
                {submitting ? (
                  <>
                    <i className="fas fa-spinner fa-spin" /> Gerando Código...
                  </>
                ) : (
                  <>
                    Receber Código de Acesso <i className="fas fa-arrow-right" />
                  </>
                )}
              </button>

              <div className="splash-demo-fill-row">
                <button type="button" className="text-link" onClick={handleUseDemoContact}>
                  Usar conta demo (Mariana Silva)
                </button>
              </div>
            </div>
          )}

          {/* ETAPA B: VALIDAÇÃO DO CÓDIGO OTP */}
          {step === 'otp' && (
            <div className="splash-card">
              <h3 className="step-title">Confirme seu Código 🔐</h3>
              <p className="step-subtitle">
                Enviamos um código de 6 dígitos para <strong>{targetDisplay}</strong>.
              </p>

              <div className="otp-grid">
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      otpInputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    aria-label={`Dígito ${idx + 1} do código`}
                    className="otp-input"
                    value={digit}
                    onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    onPaste={handleOtpPaste}
                  />
                ))}
              </div>

              <div className="demo-hint">
                <i className="fas fa-info-circle" style={{ marginTop: 2 }} />
                <div style={{ flex: 1 }}>
                  {previewOtpCode ? (
                    <>
                      <span>
                        <strong>Código gerado (Preview):</strong> <code>{previewOtpCode}</code> — digite os 6 dígitos
                        acima ou{' '}
                      </span>
                      <button type="button" className="demo-fill-inline-btn" onClick={fillPreviewOtp}>
                        preencher automaticamente
                      </button>
                      <span>.</span>
                    </>
                  ) : (
                    <span>Digite o código de 6 dígitos recebido em {targetDisplay} para validar a entrada.</span>
                  )}
                </div>
              </div>

              {resendInfo && <p className="splash-info-msg">{resendInfo}</p>}

              {otpError && (
                <p className="splash-error-msg" role="alert">
                  {otpError}
                </p>
              )}

              <button
                type="button"
                className="splash-btn-primary"
                disabled={submitting}
                onClick={verifyOtpAndEnter}
              >
                {submitting ? (
                  <>
                    <i className="fas fa-spinner fa-spin" /> Validando Acesso...
                  </>
                ) : (
                  <>
                    Validar e Entrar no Painel <i className="fas fa-check-circle" />
                  </>
                )}
              </button>

              <div className="link-row">
                <button type="button" className="text-link" onClick={handleBackToIdentify}>
                  ← Alterar contato
                </button>
                <button
                  type="button"
                  className="text-link"
                  disabled={submitting}
                  onClick={() => requestOtpChallenge(true)}
                >
                  Reenviar código
                </button>
              </div>
            </div>
          )}

          {/* ETAPA C: SESSÃO ATIVA */}
          {step === 'success' && verifiedSession && (
            <div className="splash-card" style={{ textAlign: 'center' }}>
              <div className="splash-success-icon">
                <i className="fas fa-check" />
              </div>
              <h3 className="step-title">Acesso Liberado!</h3>
              <p className="step-subtitle">
                Olá, {verifiedSession.user.name}! Seu vínculo com {verifiedSession.contactDisplay || targetDisplay} está
                ativo. Redirecionando para o painel...
              </p>
              <button type="button" className="splash-btn-primary" onClick={handleEnterDashboard}>
                Abrir Início (Dashboard) <i className="fas fa-home" />
              </button>
            </div>
          )}

          {/* PILARES DO APP */}
          <div className="trust-list">
            <div className="trust-item">
              <div className="trust-icon" style={{ background: 'var(--green-light)', color: 'var(--green)' }}>
                <i className="fas fa-search-dollar" />
              </div>
              <div>
                <h4>Auditoria Forense Automática</h4>
                <p>Detecta PIX agendado, nota duplicada e CNPJ inapto</p>
              </div>
            </div>
            <div className="trust-item">
              <div className="trust-icon" style={{ background: 'var(--blue-light)', color: 'var(--blue)' }}>
                <i className="fas fa-file-invoice" />
              </div>
              <div>
                <h4>Prestação de Contas Pronta</h4>
                <p>Relatórios organizados por obra para enviar ao cliente</p>
              </div>
            </div>
          </div>
        </div>

        <p className="lgpd-note">
          Ao continuar, você concorda com o tratamento seguro dos comprovantes conforme a LGPD. Nenhum dado é
          compartilhado sem sua autorização.
        </p>
      </main>
    </>
  );
};
