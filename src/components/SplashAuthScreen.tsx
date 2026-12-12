import React, { useEffect, useRef, useState } from 'react';
import { AuthSessionResponse, OtpRequestResponse } from '../types/copiloto';
import { apiRequest } from '../services/apiClient';
import {
  checkGoogleRedirectResult,
  loginWithGoogle,
  syncGoogleUserToFirestore,
} from '../services/firebaseClient';
import { getNicheById, NICHES_CATALOG, NicheId } from '../../shared/niches';
import { resizeImageFileToDataUrl } from '../utils/imageResize';

interface SplashAuthScreenProps {
  playSplash?: boolean;
  onAuthenticated: (session: AuthSessionResponse) => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type LoginMode = 'password' | 'otp';
type ChannelType = 'whatsapp' | 'email' | 'document';
type AuthView = 'login' | 'register';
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

function formatCpfCnpjMask(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 14);
  if (digits.length <= 11) {
    if (digits.length > 9) {
      return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
    }
    if (digits.length > 6) {
      return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
    }
    if (digits.length > 3) {
      return `${digits.slice(0, 3)}.${digits.slice(3)}`;
    }
    return digits;
  }
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

function detectIdentifierHint(raw: string): { label: string; icon: string } | null {
  const val = raw.trim();
  if (!val) return null;
  if (val.includes('@') || /[a-zA-Z]/.test(val)) {
    return { label: 'E-mail', icon: 'far fa-envelope' };
  }
  const digits = val.replace(/\D/g, '');
  if (digits.length === 14) return { label: 'CNPJ', icon: 'fas fa-building' };
  if (digits.length === 11 && !val.includes('(') && !val.includes('-')) {
    return { label: 'CPF / WhatsApp', icon: 'fas fa-id-card' };
  }
  if (val.includes('(') || digits.length >= 10) {
    return { label: 'WhatsApp / CPF', icon: 'fab fa-whatsapp' };
  }
  return { label: 'CPF / CNPJ / Tel', icon: 'fas fa-id-card' };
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

  // Mode: Login vs Cadastro
  const [authView, setAuthView] = useState<AuthView>('login');

  // Login mode: Com Senha vs Código Rápido (OTP)
  const [loginMode, setLoginMode] = useState<LoginMode>('password');
  const [step, setStep] = useState<AuthStep>('identify');

  // Login com senha
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Login com código rápido (OTP)
  const [channel, setChannel] = useState<ChannelType>('whatsapp');
  const [phoneInput, setPhoneInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [docOtpInput, setDocOtpInput] = useState('');
  const [nameInput, setNameInput] = useState('');

  const [identifyError, setIdentifyError] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  // OTP challenge states
  const [challengeId, setChallengeId] = useState('');
  const [targetDisplay, setTargetDisplay] = useState('');
  const [previewOtpCode, setPreviewOtpCode] = useState<string | undefined>(undefined);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [resendInfo, setResendInfo] = useState<string | null>(null);
  const [verifiedSession, setVerifiedSession] = useState<AuthSessionResponse | null>(null);

  // Registration states
  const [selectedNicheId, setSelectedNicheId] = useState<NicheId>('obras_imoveis');
  const [regName, setRegName] = useState('');
  const [regOrgName, setRegOrgName] = useState('');
  const [regDocument, setRegDocument] = useState('');
  const [regBirthDate, setRegBirthDate] = useState('');
  const [regOfficialDoc, setRegOfficialDoc] = useState('');
  const [regAvatarUrl, setRegAvatarUrl] = useState('');
  const [regPhotoLoading, setRegPhotoLoading] = useState(false);
  const [regPhotoError, setRegPhotoError] = useState<string | null>(null);
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regSubmitting, setRegSubmitting] = useState(false);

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
    }, 800);
    return () => window.clearTimeout(timer);
  }, [step, verifiedSession, onAuthenticated]);

  const completeGoogleBackendSession = async (firebaseUser: NonNullable<Awaited<ReturnType<typeof loginWithGoogle>>>) => {
    const email = firebaseUser.email || '';
    const name = firebaseUser.displayName || email.split('@')[0] || 'Gestor Google';
    const avatarUrl = firebaseUser.photoURL || '';
    const uid = firebaseUser.uid;

    // Sync user record in Firestore without blocking login
    void syncGoogleUserToFirestore(firebaseUser).catch(() => {});

    const session = await apiRequest<AuthSessionResponse>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ email, name, avatarUrl, uid }),
    });

    setVerifiedSession(session);
    setTargetDisplay(email);
    setStep('success');
    onNotify?.(`Autenticado com Google com sucesso (${name})!`, 'success');
  };

  useEffect(() => {
    let active = true;
    checkGoogleRedirectResult()
      .then(async (redirectUser) => {
        if (!active || !redirectUser) return;
        setGoogleSubmitting(true);
        try {
          await completeGoogleBackendSession(redirectUser);
        } catch (err) {
          if (active) {
            const msg = err instanceof Error ? err.message : 'Falha na autenticação com Google.';
            setIdentifyError(msg);
            onNotify?.(msg, 'error');
          }
        } finally {
          if (active) setGoogleSubmitting(false);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleGoogleAuth = async () => {
    setIdentifyError(null);
    setGoogleSubmitting(true);
    try {
      const firebaseUser = await loginWithGoogle();
      if (!firebaseUser) return;
      await completeGoogleBackendSession(firebaseUser);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha na autenticação com Google.';
      setIdentifyError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleSelectLoginMode = (nextMode: LoginMode) => {
    setLoginMode(nextMode);
    setIdentifyError(null);
  };

  const handleSelectChannel = (nextChannel: ChannelType) => {
    setChannel(nextChannel);
    setIdentifyError(null);
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhoneInput(formatPhoneMask(e.target.value));
    if (identifyError) setIdentifyError(null);
  };

  const handleUseDemoContact = () => {
    if (loginMode === 'password') {
      setLoginIdentifier('mariana.silva@copilotoobra.com.br');
      setLoginPassword('Audita@123');
    } else if (channel === 'whatsapp') {
      setPhoneInput('(11) 98765-4321');
    } else if (channel === 'email') {
      setEmailInput('mariana.silva@copilotoobra.com.br');
    } else {
      setDocOtpInput('04.252.011/0001-10');
    }
    setNameInput('Mariana Silva');
    setIdentifyError(null);
  };

  const handleLoginWithPassword = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const cleanId = loginIdentifier.trim();
    if (!cleanId) {
      setIdentifyError('Digite seu E-mail, número do WhatsApp, CPF ou CNPJ.');
      return;
    }
    if (!loginPassword) {
      setIdentifyError('Digite sua senha para acessar.');
      return;
    }

    setIdentifyError(null);
    setSubmitting(true);

    try {
      const session = await apiRequest<AuthSessionResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: cleanId,
          password: loginPassword,
        }),
      });

      setVerifiedSession(session);
      setStep('success');
    } catch (err) {
      setIdentifyError(err instanceof Error ? err.message : 'Falha ao validar suas credenciais.');
    } finally {
      setSubmitting(false);
    }
  };

  const requestOtpChallenge = async (isResend = false) => {
    let contactValue = '';

    if (channel === 'whatsapp') {
      contactValue = phoneInput.trim();
      const rawPhone = phoneInput.replace(/\D/g, '');
      if (rawPhone.length < 10) {
        setIdentifyError('Digite um número de WhatsApp válido com DDD.');
        return;
      }
    } else if (channel === 'email') {
      contactValue = emailInput.trim();
      if (!emailInput.includes('@') || !emailInput.includes('.')) {
        setIdentifyError('Digite um endereço de e-mail válido.');
        return;
      }
    } else {
      contactValue = docOtpInput.trim();
      const docDigits = docOtpInput.replace(/\D/g, '');
      if (docDigits.length !== 11 && docDigits.length !== 14) {
        setIdentifyError('Digite um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.');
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

  const handleRegPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setRegPhotoError(null);
    setRegError(null);
    setRegPhotoLoading(true);
    try {
      const compressedDataUrl = await resizeImageFileToDataUrl(file, 512);
      setRegAvatarUrl(compressedDataUrl);
      onNotify?.('Foto de perfil adicionada com sucesso!', 'success');
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar a foto. Tente PNG, JPG ou WEBP.';
      setRegPhotoError(message);
      onNotify?.(message, 'error');
    } finally {
      setRegPhotoLoading(false);
    }
  };

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    const niche = getNicheById(selectedNicheId);

    if (!regAvatarUrl) {
      setRegPhotoError('Envie sua foto ou logotipo da empresa para continuar.');
      setRegError('Envie sua foto ou logotipo da empresa para continuar.');
      return;
    }
    if (!regName.trim() || regName.trim().length < 3) {
      setRegError('Informe seu nome completo.');
      return;
    }
    if (!regOrgName.trim()) {
      setRegError('Informe o nome da sua empresa ou organização.');
      return;
    }
    const docDigits = regDocument.replace(/\D/g, '');
    if (docDigits.length !== 11 && docDigits.length !== 14) {
      setRegError('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.');
      return;
    }
    if (!regBirthDate) {
      setRegError('Informe sua data de nascimento.');
      return;
    }
    if (niche.requiresOfficialDoc && (!regOfficialDoc.trim() || regOfficialDoc.trim().length < 3)) {
      setRegError(`Informe seu documento oficial (${niche.officialDocLabel}) para este segmento.`);
      return;
    }
    if (regPhone.replace(/\D/g, '').length < 10) {
      setRegError('Informe seu número de WhatsApp com DDD.');
      return;
    }
    if (!regEmail.includes('@') || !regEmail.includes('.')) {
      setRegError('Informe um e-mail válido.');
      return;
    }
    if (regPassword.length < 6) {
      setRegError('Crie uma senha com pelo menos 6 caracteres.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setRegError('As senhas digitadas não conferem.');
      return;
    }

    setRegError(null);
    setRegSubmitting(true);

    try {
      const session = await apiRequest<AuthSessionResponse>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          nicheId: selectedNicheId,
          name: regName.trim(),
          orgName: regOrgName.trim(),
          documentNumber: regDocument.trim(),
          birthDate: regBirthDate,
          officialDoc: regOfficialDoc.trim(),
          avatarUrl: regAvatarUrl,
          phone: regPhone.trim(),
          email: regEmail.trim(),
          password: regPassword,
          confirmPassword: regConfirmPassword,
        }),
      });

      setVerifiedSession(session);
      setTargetDisplay(regPhone.trim());
      setAuthView('login');
      setStep('success');
      onNotify?.(`Cadastro concluído no segmento ${niche.title}!`, 'success');
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'Erro ao realizar cadastro.');
    } finally {
      setRegSubmitting(false);
    }
  };

  const selectedNiche = getNicheById(selectedNicheId);
  const docDigitsCount = regDocument.replace(/\D/g, '').length;
  const identifierHint = detectIdentifierHint(loginIdentifier);
  const passwordsMatch =
    regPassword.length >= 6 && regConfirmPassword.length > 0 && regPassword === regConfirmPassword;
  const passwordsMismatch =
    regConfirmPassword.length > 0 && regPassword !== regConfirmPassword;

  return (
    <>
      {/* 1. SPLASH SCREEN */}
      <section className={`splash-screen ${splashVisible ? '' : 'hidden'}`} aria-hidden={!splashVisible}>
        <div className="splash-top-badge">
          <i className="fas fa-lock" /> Ambiente Protegido • LGPD
        </div>

        <div className="splash-center">
          <div className="mascot-ring">
            <i className="fas fa-shield-halved" />
            <span className="shield-pin">
              <i className="fas fa-check" />
            </span>
          </div>
          <h1>AuditaObra</h1>
          <p>Auditoria Forense &amp; Prestação de Contas</p>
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

      {/* 2. CABEÇALHO DO LOGIN / CADASTRO */}
      <header className="splash-login-header">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-3">
            <div className="brand-avatar">
              <i className="fas fa-shield-halved" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg leading-tight">AuditaObra</h2>
              <p className="text-[11px] opacity-90">
                {authView === 'register'
                  ? 'Cadastro Profissional & Nicho'
                  : 'Copiloto de Auditoria & Contas'}
              </p>
            </div>
          </div>

          {authView === 'register' ? (
            <button
              type="button"
              onClick={() => {
                setAuthView('login');
                setRegError(null);
              }}
              className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fas fa-arrow-left" /> Login
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAuthView('register');
                setIdentifyError(null);
              }}
              className="px-3 py-1.5 rounded-xl bg-emerald-500/30 hover:bg-emerald-500/45 border border-emerald-300/40 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fas fa-user-plus" /> Cadastrar
            </button>
          )}
        </div>

        <div className="security-banner">
          <i className="fas fa-shield-halved text-sm shrink-0" />
          <span>
            {authView === 'register'
              ? 'Escolha seu segmento (apenas 1 nicho), crie sua senha e salve sua foto no Cloudflare R2.'
              : 'Entre com Google, E-mail, WhatsApp ou CPF/CNPJ e senha — ou via Código Rápido (OTP).'}
          </span>
        </div>
      </header>

      {/* 3. CORPO DO LOGIN OU CADASTRO */}
      <main className="splash-login-body">
        {authView === 'login' ? (
          <>
            <div>
              {/* ETAPA A: IDENTIFICAÇÃO LOGIN (GOOGLE + SENHA OU CÓDIGO RÁPIDO OTP) */}
              {step === 'identify' && (
                <div className="splash-card">
                  <h3 className="step-title">Entrar na sua Conta</h3>
                  <p className="step-subtitle">
                    Acesse instantaneamente com sua conta Google ou use senha/código rápido.
                  </p>

                  {/* GOOGLE LOGIN BUTTON */}
                  <button
                    type="button"
                    onClick={handleGoogleAuth}
                    disabled={googleSubmitting}
                    className="w-full mb-3 py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold text-xs flex items-center justify-center gap-2.5 shadow-sm transition cursor-pointer"
                  >
                    {googleSubmitting ? (
                      <>
                        <i className="fas fa-spinner fa-spin text-emeraldDeep" /> Conectando ao Google...
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                          <path
                            fill="#4285F4"
                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                          />
                        </svg>
                        <span>Entrar com Google</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center my-3 text-slate-400 text-[10.5px]">
                    <div className="flex-1 border-t border-slate-200" />
                    <span className="px-2">ou entre com</span>
                    <div className="flex-1 border-t border-slate-200" />
                  </div>

                  {/* Seletor Principal: 2 Opções de Login */}
                  <div className="channel-tabs" role="tablist" aria-label="Modo de login">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={loginMode === 'password'}
                      className={`channel-tab ${loginMode === 'password' ? 'active' : ''}`}
                      onClick={() => handleSelectLoginMode('password')}
                    >
                      <i className="fas fa-lock" /> Com Senha
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={loginMode === 'otp'}
                      className={`channel-tab ${loginMode === 'otp' ? 'active' : ''}`}
                      onClick={() => handleSelectLoginMode('otp')}
                    >
                      <i className="fas fa-bolt" /> Código Rápido
                    </button>
                  </div>

                  {loginMode === 'password' ? (
                    <form onSubmit={handleLoginWithPassword}>
                      <div className="input-group">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label htmlFor="login-identifier" className="!mb-0">
                            E-mail, WhatsApp, CPF ou CNPJ
                          </label>
                          {identifierHint && (
                            <span className="font-mono text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emeraldDeep border border-emerald-200 inline-flex items-center gap-1">
                              <i className={identifierHint.icon} />
                              {identifierHint.label}
                            </span>
                          )}
                        </div>
                        <div className="input-box">
                          <i className={identifierHint?.icon || 'fas fa-user-shield'} />
                          <input
                            id="login-identifier"
                            type="text"
                            autoComplete="username"
                            placeholder="E-mail, (11) 98765-4321, CPF ou CNPJ"
                            value={loginIdentifier}
                            onChange={(e) => {
                              setLoginIdentifier(e.target.value);
                              if (identifyError) setIdentifyError(null);
                            }}
                          />
                        </div>
                      </div>

                      <div className="input-group">
                        <label htmlFor="login-password">Senha de Acesso</label>
                        <div className="input-box">
                          <i className="fas fa-key" />
                          <input
                            id="login-password"
                            type={showLoginPassword ? 'text' : 'password'}
                            autoComplete="current-password"
                            placeholder="Digite sua senha"
                            value={loginPassword}
                            onChange={(e) => {
                              setLoginPassword(e.target.value);
                              if (identifyError) setIdentifyError(null);
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => setShowLoginPassword((prev) => !prev)}
                            aria-label={showLoginPassword ? 'Ocultar senha' : 'Mostrar senha'}
                            className="text-slate-400 hover:text-emeraldDeep text-xs px-1 cursor-pointer bg-transparent border-0"
                          >
                            <i className={`far ${showLoginPassword ? 'fa-eye-slash' : 'fa-eye'}`} />
                          </button>
                        </div>
                      </div>

                      {identifyError && (
                        <p className="splash-error-msg mb-2" role="alert">
                          {identifyError}
                        </p>
                      )}

                      <button type="submit" className="splash-btn-primary" disabled={submitting}>
                        {submitting ? (
                          <>
                            <i className="fas fa-spinner fa-spin" /> Autenticando...
                          </>
                        ) : (
                          <>
                            Entrar na Conta <i className="fas fa-arrow-right" />
                          </>
                        )}
                      </button>
                    </form>
                  ) : (
                    <>
                      <div className="channel-tabs !grid-cols-3" role="tablist" aria-label="Canal do código">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={channel === 'whatsapp'}
                          className={`channel-tab text-[11px] px-1.5 ${channel === 'whatsapp' ? 'active' : ''}`}
                          onClick={() => handleSelectChannel('whatsapp')}
                        >
                          <i className="fab fa-whatsapp" /> WhatsApp
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={channel === 'email'}
                          className={`channel-tab text-[11px] px-1.5 ${channel === 'email' ? 'active' : ''}`}
                          onClick={() => handleSelectChannel('email')}
                        >
                          <i className="far fa-envelope" /> E-mail
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={channel === 'document'}
                          className={`channel-tab text-[11px] px-1.5 ${channel === 'document' ? 'active' : ''}`}
                          onClick={() => handleSelectChannel('document')}
                        >
                          <i className="fas fa-id-card" /> CPF/CNPJ
                        </button>
                      </div>

                      {channel === 'whatsapp' && (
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
                      )}

                      {channel === 'email' && (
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

                      {channel === 'document' && (
                        <div className="input-group">
                          <label htmlFor="doc-otp-input">CPF ou CNPJ Cadastrado</label>
                          <div className="input-box">
                            <i className="fas fa-id-card" />
                            <input
                              id="doc-otp-input"
                              type="text"
                              inputMode="numeric"
                              placeholder="000.000.000-00 ou 00.000.000/0001-00"
                              value={docOtpInput}
                              onChange={(e) => {
                                setDocOtpInput(formatCpfCnpjMask(e.target.value));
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

                      {identifyError && (
                        <p className="splash-error-msg mb-2" role="alert">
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
                    </>
                  )}

                  {/* BOTÃO DESTAQUE PARA TELA DE CADASTRO */}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthView('register');
                      setIdentifyError(null);
                    }}
                    className="w-full mt-2.5 py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-tealDeep text-white text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <i className="fas fa-user-plus text-emerald-400" />
                    <span>Criar Nova Conta (Cadastro Completo)</span>
                  </button>

                  <div className="splash-demo-fill-row">
                    <button type="button" className="text-link" onClick={handleUseDemoContact}>
                      Preencher conta demo (Mariana Silva)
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
                    <i className="fas fa-info-circle mt-0.5" />
                    <div className="flex-1">
                      {previewOtpCode ? (
                        <>
                          <span>
                            <strong>Código gerado (Preview):</strong> <code>{previewOtpCode}</code> — digite os 6
                            dígitos acima ou{' '}
                          </span>
                          <button type="button" className="demo-fill-inline-btn" onClick={fillPreviewOtp}>
                            preencher automaticamente
                          </button>
                          <span>.</span>
                        </>
                      ) : (
                        <span>Digite o código de 6 dígitos recebido em {targetDisplay} para validar.</span>
                      )}
                    </div>
                  </div>

                  {resendInfo && <p className="splash-info-msg mb-2">{resendInfo}</p>}

                  {otpError && (
                    <p className="splash-error-msg mb-2" role="alert">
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
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => {
                        setOtpError(null);
                        setResendInfo(null);
                        setStep('identify');
                      }}
                    >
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

              {/* ETAPA C: SESSÃO ATIVA / CADASTRO CONCLUÍDO */}
              {step === 'success' && verifiedSession && (
                <div className="splash-card text-center">
                  <div className="splash-success-icon">
                    <i className="fas fa-check" />
                  </div>
                  <h3 className="step-title">
                    {verifiedSession.isNewUser ? 'Cadastro Concluído!' : 'Acesso Liberado!'}
                  </h3>
                  <p className="step-subtitle">
                    Olá, <strong>{verifiedSession.user.name}</strong>! Seu ambiente no segmento{' '}
                    <strong>{getNicheById(verifiedSession.user.niche_id).title}</strong> já está ativo.
                  </p>
                  <button
                    type="button"
                    className="splash-btn-primary"
                    onClick={() => onAuthenticated(verifiedSession)}
                  >
                    Abrir Painel Executivo <i className="fas fa-arrow-right" />
                  </button>
                </div>
              )}

              {/* PILARES DO APP */}
              <div className="trust-list">
                <div className="trust-item">
                  <div className="trust-icon bg-emerald-50 text-emeraldDeep">
                    <i className="fas fa-microscope" />
                  </div>
                  <div>
                    <h4>Perícia PIX, CNPJ/CPF &amp; Anti-Edição</h4>
                    <p>Detecta PIX agendado, nota duplicada, PDF editado e sobrepreço</p>
                  </div>
                </div>
                <div className="trust-item">
                  <div className="trust-icon bg-sky-50 text-sky-600">
                    <i className="fas fa-file-invoice-dollar" />
                  </div>
                  <div>
                    <h4>Prestação de Contas Pronta</h4>
                    <p>Relatórios organizados por nicho para clientes, conselhos e Justiça</p>
                  </div>
                </div>
              </div>
            </div>

            <p className="lgpd-note">
              Ao continuar, você concorda com o tratamento seguro dos comprovantes conforme a LGPD.
            </p>
          </>
        ) : (
          /* ================= TELA DE CADASTRO COMPLETA ================= */
          <form onSubmit={handleSubmitRegistration} className="space-y-3 pb-6">
            {/* GOOGLE REGISTER BUTTON */}
            <div className="fintech-card p-4 space-y-2">
              <h3 className="font-display font-bold text-sm text-slate-900">Cadastro Rápido</h3>
              <p className="text-[10.5px] text-slate-500">
                Prefere não preencher o formulário? Cadastre-se em 1 clique com sua conta Google:
              </p>
              <button
                type="button"
                onClick={handleGoogleAuth}
                disabled={googleSubmitting}
                className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold text-xs flex items-center justify-center gap-2.5 shadow-sm transition cursor-pointer"
              >
                {googleSubmitting ? (
                  <>
                    <i className="fas fa-spinner fa-spin text-emeraldDeep" /> Cadastrando com Google...
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                    <span>Cadastrar / Entrar com Google</span>
                  </>
                )}
              </button>
            </div>

            {/* 1. FOTO + DADOS BÁSICOS + SENHA */}
            <div className="fintech-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display font-bold text-sm text-slate-900">
                    1. Seus Dados, Foto &amp; Senha
                  </h3>
                  <p className="text-[10.5px] text-slate-500">
                    Todos os campos identificam seus relatórios auditados
                  </p>
                </div>
                <span className="font-mono text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emeraldDeep border border-emerald-200">
                  Obrigatório
                </span>
              </div>

              {/* Upload de Foto */}
              <div className="relative space-y-1.5">
                <input
                  id="reg-photo-input"
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={handleRegPhotoChange}
                />
                <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                  <label
                    htmlFor="reg-photo-input"
                    className="w-16 h-16 rounded-2xl bg-white border-2 border-dashed border-emeraldDeep/60 flex items-center justify-center overflow-hidden relative shrink-0 cursor-pointer hover:border-emeraldDeep transition"
                  >
                    {regPhotoLoading ? (
                      <i className="fas fa-spinner fa-spin text-emeraldDeep text-lg" />
                    ) : regAvatarUrl ? (
                      <img src={regAvatarUrl} alt="Foto do usuário" className="w-full h-full object-cover" />
                    ) : (
                      <div className="text-center text-emeraldDeep">
                        <i className="fas fa-camera text-lg block" />
                        <span className="text-[8.5px] font-bold">Foto</span>
                      </div>
                    )}
                  </label>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-800">
                      {regPhotoLoading
                        ? 'Processando foto...'
                        : regAvatarUrl
                        ? 'Foto selecionada ✓'
                        : 'Enviar Foto de Perfil *'}
                    </div>
                    <p className="text-[10px] text-slate-500 leading-snug mt-0.5">
                      Salva na nuvem Cloudflare R2. Aceita qualquer foto JPG, PNG ou WEBP.
                    </p>
                    <div className="mt-1.5 flex items-center gap-3 flex-wrap">
                      <label
                        htmlFor="reg-photo-input"
                        className="text-[10.5px] font-bold text-emeraldDeep underline cursor-pointer inline-flex items-center gap-1"
                      >
                        <i className="fas fa-upload text-[9.5px]" />
                        {regAvatarUrl ? 'Alterar foto' : 'Escolher imagem do dispositivo'}
                      </label>
                      {regAvatarUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setRegAvatarUrl('');
                            setRegPhotoError(null);
                          }}
                          className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Remover
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                {regPhotoError && (
                  <p className="text-[11px] font-semibold text-rose-600 flex items-center gap-1.5 px-1">
                    <i className="fas fa-circle-exclamation shrink-0" />
                    <span>{regPhotoError}</span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                  Nome Completo *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Dr. Ricardo Almeida"
                  value={regName}
                  onChange={(e) => {
                    setRegName(e.target.value);
                    if (regError) setRegError(null);
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                  Empresa / Escritório / Entidade *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Clínica Vida Saúde ou Construtora Alfa"
                  value={regOrgName}
                  onChange={(e) => {
                    setRegOrgName(e.target.value);
                    if (regError) setRegError(null);
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                    CPF ou CNPJ *{' '}
                    <span className="font-mono text-[9px] text-emeraldDeep">
                      {docDigitsCount === 11
                        ? '(CPF)'
                        : docDigitsCount === 14
                        ? '(CNPJ)'
                        : ''}
                    </span>
                  </label>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    placeholder="000.000.000-00 ou CNPJ"
                    value={regDocument}
                    onChange={(e) => {
                      setRegDocument(formatCpfCnpjMask(e.target.value));
                      if (regError) setRegError(null);
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                    Data de Nascimento *
                  </label>
                  <input
                    type="date"
                    required
                    max={new Date().toISOString().split('T')[0]}
                    value={regBirthDate}
                    onChange={(e) => {
                      setRegBirthDate(e.target.value);
                      if (regError) setRegError(null);
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                    WhatsApp (com DDD) *
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="(11) 98765-4321"
                    maxLength={15}
                    value={regPhone}
                    onChange={(e) => {
                      setRegPhone(formatPhoneMask(e.target.value));
                      if (regError) setRegError(null);
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                    E-mail Profissional *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="contato@empresa.com.br"
                    value={regEmail}
                    onChange={(e) => {
                      setRegEmail(e.target.value);
                      if (regError) setRegError(null);
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand focus:bg-white"
                  />
                </div>
              </div>

              {/* Senha e Redigitar Senha */}
              <div className="pt-1.5 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-bold text-slate-800 flex items-center gap-1.5">
                    <i className="fas fa-lock text-emeraldDeep" /> Senha de Acesso *
                  </span>
                  <span className="text-[9.5px] font-mono text-slate-500">Mín. 6 caracteres</span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="reg-password" className="block text-[10.5px] font-bold text-slate-700 mb-1">
                      Senha *
                    </label>
                    <div className="relative">
                      <input
                        id="reg-password"
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        placeholder="Crie sua senha"
                        value={regPassword}
                        onChange={(e) => {
                          setRegPassword(e.target.value);
                          if (regError) setRegError(null);
                        }}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-3 pr-8 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand focus:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((p) => !p)}
                        aria-label={showRegPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-emeraldDeep text-xs cursor-pointer bg-transparent border-0"
                      >
                        <i className={`far ${showRegPassword ? 'fa-eye-slash' : 'fa-eye'}`} />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-confirm-password"
                      className="block text-[10.5px] font-bold text-slate-700 mb-1"
                    >
                      Redigitar Senha *
                    </label>
                    <div className="relative">
                      <input
                        id="reg-confirm-password"
                        type={showRegConfirmPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        placeholder="Repita a senha"
                        value={regConfirmPassword}
                        onChange={(e) => {
                          setRegConfirmPassword(e.target.value);
                          if (regError) setRegError(null);
                        }}
                        className={`w-full bg-slate-50 border rounded-xl pl-3 pr-8 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:bg-white ${
                          passwordsMismatch
                            ? 'border-rose-400 focus:border-rose-500'
                            : passwordsMatch
                            ? 'border-emeraldDeep focus:border-emeraldDeep'
                            : 'border-slate-200 focus:border-emeraldBrand'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegConfirmPassword((p) => !p)}
                        aria-label={showRegConfirmPassword ? 'Ocultar confirmação' : 'Mostrar confirmação'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-emeraldDeep text-xs cursor-pointer bg-transparent border-0"
                      >
                        <i className={`far ${showRegConfirmPassword ? 'fa-eye-slash' : 'fa-eye'}`} />
                      </button>
                    </div>
                  </div>
                </div>

                {passwordsMismatch && (
                  <p className="text-[10.5px] font-semibold text-rose-600 flex items-center gap-1">
                    <i className="fas fa-circle-exclamation" /> As senhas digitadas não conferem.
                  </p>
                )}
                {passwordsMatch && (
                  <p className="text-[10.5px] font-semibold text-emeraldDeep flex items-center gap-1">
                    <i className="fas fa-circle-check" /> As senhas conferem ✓
                  </p>
                )}
              </div>
            </div>

            {/* 2. ESCOLHA ÚNICA DE NICHO / SEGMENTO DE TRABALHO */}
            <div className="fintech-card p-4 space-y-2.5">
              <div>
                <h3 className="font-display font-bold text-sm text-slate-900">
                  2. Segmento do seu Trabalho *
                </h3>
                <p className="text-[10.5px] text-slate-500">
                  Escolha apenas <strong>1 nicho principal</strong> para calibrar o motor forense e os
                  relatórios:
                </p>
              </div>

              <div className="space-y-2">
                {NICHES_CATALOG.map((niche) => {
                  const isSelected = selectedNicheId === niche.id;
                  return (
                    <button
                      key={niche.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => {
                        setSelectedNicheId(niche.id);
                        setRegError(null);
                      }}
                      className={`w-full text-left p-3 rounded-2xl border transition cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-50/80 border-emeraldDeep ring-2 ring-emeraldBrand/30'
                          : 'bg-slate-50/80 hover:bg-slate-100 border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-base shrink-0">{niche.emoji}</span>
                          <span className="font-display font-bold text-xs text-slate-900 leading-tight">
                            {niche.title}
                          </span>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border text-[10px] ${
                            isSelected
                              ? 'bg-emeraldDeep border-emeraldDeep text-white'
                              : 'bg-white border-slate-300 text-transparent'
                          }`}
                        >
                          <i className="fas fa-check" />
                        </span>
                      </div>
                      <p className="text-[10.5px] text-slate-600 leading-snug mt-1">
                        {niche.description}
                      </p>
                      {niche.requiresOfficialDoc && (
                        <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 font-mono text-[9.5px] font-bold text-slate-700">
                          <i className="fas fa-id-card text-emeraldDeep" />
                          Exige documento oficial: {niche.officialDocLabel}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. DOCUMENTO OFICIAL DO NICHO SELECIONADO */}
            <div className="fintech-card p-4 space-y-2 border-emerald-200/80 bg-gradient-to-b from-white to-emerald-50/30">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-slateDark text-emerald-400 flex items-center justify-center text-xs shrink-0">
                    <i className="fas fa-id-card" />
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-xs text-slate-900">
                      3. Documento Oficial ({selectedNiche.shortTitle})
                    </h3>
                    <p className="text-[10px] text-slate-500">
                      {selectedNiche.requiresOfficialDoc
                        ? 'Obrigatório para emissão de laudos neste segmento'
                        : 'Opcional para o segmento selecionado'}
                    </p>
                  </div>
                </div>
                <span
                  className={`font-mono text-[9px] font-bold px-2 py-0.5 rounded-full ${
                    selectedNiche.requiresOfficialDoc
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {selectedNiche.requiresOfficialDoc ? 'Obrigatório' : 'Opcional'}
                </span>
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                  {selectedNiche.officialDocLabel}{' '}
                  {selectedNiche.requiresOfficialDoc ? '*' : ''}
                </label>
                <input
                  type="text"
                  required={selectedNiche.requiresOfficialDoc}
                  placeholder={selectedNiche.officialDocPlaceholder}
                  value={regOfficialDoc}
                  onChange={(e) => setRegOfficialDoc(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
                />
              </div>
            </div>

            {regError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                <i className="fas fa-circle-exclamation text-rose-600 shrink-0" />
                <span>{regError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={regSubmitting}
              className="splash-btn-primary"
            >
              {regSubmitting ? (
                <>
                  <i className="fas fa-spinner fa-spin" /> Criando Conta no Banco...
                </>
              ) : (
                <>
                  <i className="fas fa-check-circle" /> Concluir Cadastro &amp; Acessar App
                </>
              )}
            </button>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setAuthView('login');
                  setRegError(null);
                }}
                className="text-link"
              >
                Já tem cadastro? Voltar para o Login
              </button>
            </div>
          </form>
        )}
      </main>
    </>
  );
};
