import React, { useEffect, useState } from 'react';
import { ProfileResponse } from '../types/copiloto';
import { apiRequest, resolveApiUrl } from '../services/apiClient';
import { getNicheById, NICHES_CATALOG } from '../../shared/niches';
import { resizeImageFileToDataUrl } from '../utils/imageResize';
import { PWAInstallButton } from './PWAInstallButton';

interface PerfilScreenProps {
  data: ProfileResponse | null;
  loading: boolean;
  onProfileSaved: (updated: ProfileResponse) => void;
  onRefresh: () => Promise<void>;
  onGoBack: () => void;
  onLogout: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function getInitials(name: string): string {
  const parts = (name || 'MS').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const PerfilScreen: React.FC<PerfilScreenProps> = ({
  data,
  loading,
  onProfileSaved,
  onRefresh,
  onGoBack,
  onLogout,
  onNotify,
}) => {

  const [name, setName] = useState('Mariana Silva');
  const [orgName, setOrgName] = useState('');
  const [nicheId, setNicheId] = useState('obras_imoveis');
  const [documentNumber, setDocumentNumber] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [role, setRole] = useState('Gestor(a)');
  const [professionalDoc, setProfessionalDoc] = useState('');
  const [phone, setPhone] = useState('(11) 98765-4321');
  const [pixType, setPixType] = useState('CPF/CNPJ');
  const [pixKey, setPixKey] = useState('');
  const [reportSignature, setReportSignature] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  const [ruleScheduled, setRuleScheduled] = useState(true);
  const [ruleDuplicate, setRuleDuplicate] = useState(true);
  const [ruleCnpj, setRuleCnpj] = useState(true);
  const [saving, setSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (!data) return;
    setName(data.user.name || '');
    setOrgName(data.user.org_name || '');
    setNicheId(data.user.niche_id || 'obras_imoveis');
    setDocumentNumber(data.user.document_number || '');
    setBirthDate(data.user.birth_date || '');
    setRole(data.user.role || 'Gestor(a)');
    setProfessionalDoc(data.user.professional_doc || '');
    setPhone(data.user.phone || '');
    setPixType(data.user.pix_type || 'CPF/CNPJ');
    setPixKey(data.user.pix_key || '');
    setReportSignature(
      data.user.report_signature || `Atenciosamente, ${data.user.name} • AuditaObra`
    );
    setAvatarUrl(data.user.avatar_url || '');
    setAvatarLoadError(false);

    setRuleScheduled(data.rules.block_scheduled_pix !== 0);
    setRuleDuplicate(data.rules.detect_duplicate_notes !== 0);
    setRuleCnpj(data.rules.check_cnpj_cnae !== 0);
  }, [data]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const compressedDataUrl = await resizeImageFileToDataUrl(file, 512);
      setAvatarUrl(compressedDataUrl);
      setAvatarLoadError(false);
      onNotify('Foto carregada! Clique em Salvar para enviar para o Cloudflare R2.', 'info');
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Escolha uma imagem PNG, JPG ou WEBP para sua foto de perfil.',
        'error'
      );
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onNotify('Informe seu nome completo.', 'error');
      return;
    }
    setSaving(true);
    try {
      const updated = await apiRequest<ProfileResponse>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name: name.trim(),
          orgName: orgName.trim(),
          nicheId,
          documentNumber: documentNumber.trim(),
          birthDate,
          role,
          professionalDoc: professionalDoc.trim(),
          phone: phone.trim(),
          pixType,
          pixKey: pixKey.trim(),
          reportSignature: reportSignature.trim(),
          avatarUrl,
          rules: {
            block_scheduled_pix: ruleScheduled,
            detect_duplicate_notes: ruleDuplicate,
            check_cnpj_cnae: ruleCnpj,
          },
        }),
      });
      onProfileSaved(updated);
      await onRefresh();
      onNotify('Perfil salvo e sincronizado com o banco de dados!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar perfil.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const hasExistingPassword = Boolean(data?.user.has_password);

    if (hasExistingPassword && !currentPassword) {
      onNotify('Informe sua senha atual para alterá-la.', 'error');
      return;
    }
    if (newPassword.length < 6) {
      onNotify('A nova senha deve ter pelo menos 6 caracteres.', 'error');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      onNotify('As novas senhas digitadas não conferem.', 'error');
      return;
    }

    setSavingPassword(true);
    try {
      await apiRequest<{ ok: boolean; has_password: boolean }>('/api/profile/password', {
        method: 'PUT',
        body: JSON.stringify({
          currentPassword: hasExistingPassword ? currentPassword : undefined,
          newPassword,
          confirmPassword: confirmNewPassword,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      await onRefresh();
      onNotify('Senha de acesso atualizada e sincronizada com o banco!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao atualizar senha.', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-slate-500 gap-3">
        <i className="fas fa-circle-notch fa-spin text-2xl text-emeraldDeep" />
        <span className="text-xs font-semibold">Carregando seu perfil...</span>
      </div>
    );
  }

  const currentNiche = getNicheById(nicheId);
  const linkedChannelText = phone
    ? `WhatsApp • ${phone}`
    : `E-mail • ${data?.user.email || ''}`;

  return (
    <section className="tab-screen space-y-4">
      <input
        id="perfil-photo-input"
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={handlePhotoSelect}
      />

      {/* Hero do Perfil */}
      <div className="hero-gradient rounded-2xl p-4 text-white shadow-lg">
        <div className="flex items-center justify-between mb-3">
          <button
            type="button"
            onClick={onGoBack}
            className="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <i className="fas fa-arrow-left" /> Voltar
          </button>
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
            Meu Perfil
          </span>
          <button
            type="button"
            onClick={onLogout}
            className="px-2.5 py-1 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 border border-rose-400/30 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <i className="fas fa-sign-out-alt" /> Sair
          </button>
        </div>

        <div className="flex items-center gap-3.5">
          <label
            htmlFor="perfil-photo-input"
            title="Alterar foto do perfil"
            className="w-16 h-16 rounded-2xl bg-white text-emeraldDeep font-display font-bold text-xl flex items-center justify-center relative overflow-hidden shadow-md shrink-0 cursor-pointer"
          >
            {avatarUrl && !avatarLoadError ? (
              <img
                src={avatarUrl.startsWith('data:') ? avatarUrl : resolveApiUrl(avatarUrl)}
                alt={name}
                className="w-full h-full object-cover"
                onError={() => setAvatarLoadError(true)}
              />
            ) : (
              <span>{getInitials(name)}</span>
            )}
            <span className="absolute bottom-0.5 right-0.5 w-6 h-6 rounded-full bg-emeraldDeep text-white text-[10px] flex items-center justify-center border-2 border-white">
              <i className="fas fa-camera" />
            </span>
          </label>

          <div className="min-w-0">
            <h2 className="font-display font-bold text-base truncate">{name || 'Usuário'}</h2>
            <p className="text-[11px] text-slate-300 truncate">
              {currentNiche.emoji} {currentNiche.title}
            </p>
            <span className="inline-flex items-center gap-1.5 mt-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-[10px] font-mono text-emerald-200">
              <i className="fas fa-shield-halved" /> {linkedChannelText}
            </span>
          </div>
        </div>
      </div>

      {/* Formulário */}
      <form onSubmit={handleSaveProfile} className="space-y-3.5">
        <div className="fintech-card p-4 space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emeraldDeep flex items-center justify-center text-xs">
              <i className="fas fa-id-badge" />
            </div>
            <h3 className="font-display font-bold text-xs text-slate-900">
              Dados Cadastrais &amp; Segmento
            </h3>
          </div>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
              Nome Completo
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
            />
          </div>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
              Empresa / Escritório / Entidade
            </label>
            <input
              type="text"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                CPF ou CNPJ
              </label>
              <input
                type="text"
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                placeholder="000.000.000-00"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
              />
            </div>
            <div>
              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                Data de Nascimento
              </label>
              <input
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
              Segmento de Atuação (Nicho Único)
            </label>
            <select
              value={nicheId}
              onChange={(e) => {
                const next = e.target.value;
                setNicheId(next);
                setRole(getNicheById(next).defaultRole);
              }}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
            >
              {NICHES_CATALOG.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.emoji} {n.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
              Documento Oficial ({currentNiche.officialDocLabel})
            </label>
            <input
              type="text"
              placeholder={currentNiche.officialDocPlaceholder}
              value={professionalDoc}
              onChange={(e) => setProfessionalDoc(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
            />
          </div>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
              WhatsApp de Envio de Recibos
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
            />
          </div>
        </div>

        <div className="fintech-card p-4 space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center text-xs">
              <i className="fas fa-wallet" />
            </div>
            <h3 className="font-display font-bold text-xs text-slate-900">
              Reembolso &amp; Assinatura
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                Tipo de Chave PIX
              </label>
              <select
                value={pixType}
                onChange={(e) => setPixType(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
              >
                <option value="CPF/CNPJ">CPF / CNPJ</option>
                <option value="Celular">Celular</option>
                <option value="E-mail">E-mail</option>
                <option value="Aleatória">Chave Aleatória</option>
              </select>
            </div>
            <div>
              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                Sua Chave PIX
              </label>
              <input
                type="text"
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
              Assinatura Automática nos Relatórios
            </label>
            <input
              type="text"
              value={reportSignature}
              onChange={(e) => setReportSignature(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
            />
          </div>
        </div>

        <div className="fintech-card p-4 space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center text-xs">
              <i className="fas fa-shield-halved" />
            </div>
            <h3 className="font-display font-bold text-xs text-slate-900">
              Regras do Copiloto Auditor
            </h3>
          </div>

          <div className="flex items-center justify-between gap-3 py-1 border-b border-slate-100">
            <div>
              <div className="text-xs font-bold text-slate-800">Bloquear PIX Agendado</div>
              <div className="text-[10px] text-slate-500">
                Alerta crítico se não houver liquidação
              </div>
            </div>
            <label className="profile-switch">
              <input
                type="checkbox"
                checked={ruleScheduled}
                onChange={(e) => setRuleScheduled(e.target.checked)}
              />
              <span className="profile-slider" />
            </label>
          </div>

          <div className="flex items-center justify-between gap-3 py-1 border-b border-slate-100">
            <div>
              <div className="text-xs font-bold text-slate-800">Detectar Nota Duplicada</div>
              <div className="text-[10px] text-slate-500">
                Bloqueia colisão SHA-256 e cobrança dupla
              </div>
            </div>
            <label className="profile-switch">
              <input
                type="checkbox"
                checked={ruleDuplicate}
                onChange={(e) => setRuleDuplicate(e.target.checked)}
              />
              <span className="profile-slider" />
            </label>
          </div>

          <div className="flex items-center justify-between gap-3 py-1">
            <div>
              <div className="text-xs font-bold text-slate-800">Validar CNPJ vs CPF</div>
              <div className="text-[10px] text-slate-500">
                Verifica situação cadastral e identifica CPF/CNPJ
              </div>
            </div>
            <label className="profile-switch">
              <input
                type="checkbox"
                checked={ruleCnpj}
                onChange={(e) => setRuleCnpj(e.target.checked)}
              />
              <span className="profile-slider" />
            </label>
          </div>
        </div>

        {/* Status do Armazenamento Cloudflare R2 */}
        <div className="fintech-card p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center text-xs shrink-0">
                <i className="fas fa-cloud-check" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display font-bold text-xs text-slate-900">
                  Armazenamento Cloudflare R2
                </h3>
                <p className="text-[10px] text-slate-500 truncate">
                  {data?.storage?.bucketVerified
                    ? `Bucket ${data.storage.bucketName} conectado ✓`
                    : 'Verificação automática de arquivos'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onRefresh()}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[10px] cursor-pointer"
            >
              <i className="fas fa-rotate mr-1" /> Checar R2
            </button>
          </div>

          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 text-[10.5px] flex items-center justify-between gap-2">
            <span className="text-slate-600 font-medium">Foto de Perfil no R2:</span>
            <span
              className={`font-mono font-bold ${
                data?.avatarR2Meta?.exists ? 'text-emeraldDeep' : 'text-amber-600'
              }`}
            >
              {data?.avatarR2Meta?.exists
                ? `Verificada ✓ (${Math.max(1, Math.round(data.avatarR2Meta.sizeBytes / 1024))} KB)`
                : avatarUrl
                ? 'Aguardando salvar'
                : 'Não enviada'}
            </span>
          </div>

          {data?.storage && (
            <div className="grid grid-cols-3 gap-2 text-center text-[10px]">
              <div className="bg-slate-50 rounded-xl p-2 border border-slate-100">
                <div className="font-mono font-bold text-xs text-slate-900">
                  {data.storage.counts.receipts}
                </div>
                <div className="text-slate-500">Extratos R2</div>
              </div>
              <div className="bg-slate-50 rounded-xl p-2 border border-slate-100">
                <div className="font-mono font-bold text-xs text-slate-900">
                  {data.storage.counts.reports}
                </div>
                <div className="text-slate-500">Laudos JSON</div>
              </div>
              <div className="bg-slate-50 rounded-xl p-2 border border-slate-100">
                <div className="font-mono font-bold text-xs text-slate-900">
                  {data.storage.counts.exports}
                </div>
                <div className="text-slate-500">Exportações</div>
              </div>
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-emeraldBrand to-emeraldDeep text-white font-bold text-xs shadow-md flex items-center justify-center gap-2 cursor-pointer"
        >
          <i className={`fas ${saving ? 'fa-spinner fa-spin' : 'fa-check'}`} />
          <span>{saving ? 'Salvando no banco...' : 'Salvar Alterações do Perfil'}</span>
        </button>

        {avatarUrl && (
          <button
            type="button"
            onClick={() => setAvatarUrl('')}
            className="w-full py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs cursor-pointer"
          >
            Restaurar Iniciais Padrão
          </button>
        )}
      </form>

      {/* Segurança & Senha de Acesso */}
      <form onSubmit={handleSavePassword} className="fintech-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emeraldDeep flex items-center justify-center text-xs shrink-0">
              <i className="fas fa-key" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-bold text-xs text-slate-900">
                Senha de Acesso
              </h3>
              <p className="text-[10px] text-slate-500">
                Entre com E-mail, WhatsApp ou CPF/CNPJ e senha
              </p>
            </div>
          </div>
          <span
            className={`font-mono text-[9px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
              data?.user.has_password
                ? 'bg-emerald-50 text-emeraldDeep border border-emerald-200'
                : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            {data?.user.has_password ? 'Ativa ✓' : 'Definir senha'}
          </span>
        </div>

        {data?.user.has_password && (
          <div>
            <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
              Senha Atual
            </label>
            <input
              type={showNewPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Digite sua senha atual"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
              Nova Senha
            </label>
            <input
              type={showNewPassword ? 'text' : 'password'}
              autoComplete="new-password"
              minLength={6}
              placeholder="Mín. 6 caracteres"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
            />
          </div>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
              Redigitar Nova Senha
            </label>
            <input
              type={showNewPassword ? 'text' : 'password'}
              autoComplete="new-password"
              minLength={6}
              placeholder="Repita a senha"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emeraldBrand"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowNewPassword((p) => !p)}
            className="text-[10.5px] font-bold text-slate-600 hover:text-emeraldDeep flex items-center gap-1 cursor-pointer bg-transparent border-0"
          >
            <i className={`far ${showNewPassword ? 'fa-eye-slash' : 'fa-eye'}`} />
            <span>{showNewPassword ? 'Ocultar senhas' : 'Mostrar senhas'}</span>
          </button>

          <button
            type="submit"
            disabled={savingPassword}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-tealDeep text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer"
          >
            <i className={`fas ${savingPassword ? 'fa-spinner fa-spin' : 'fa-lock'}`} />
            <span>{savingPassword ? 'Atualizando...' : data?.user.has_password ? 'Alterar Senha' : 'Criar Senha'}</span>
          </button>
        </div>
      </form>

      {/* Instalar como App Android / iOS */}
      <PWAInstallButton variant="card" />

      {/* Download do ZIP do Projeto */}
      <div className="fintech-card p-4 space-y-2.5 border-slate-200/80 bg-gradient-to-br from-white to-slate-50/60">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center text-sm shrink-0">
              <i className="fas fa-file-zipper" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-bold text-xs text-slate-900">
                Baixar Projeto Completo (ZIP)
              </h3>
              <p className="text-[10px] text-slate-500">
                Front-end React, Back-end Node/Express e Projeto Android Capacitor
              </p>
            </div>
          </div>
          <span className="font-mono text-[9px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
            ZIP • ~3 MB
          </span>
        </div>

        <a
          href="/api/project/zip/download"
          download="AuditaObra-projeto-completo.zip"
          className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer no-underline shadow-sm transition"
        >
          <i className="fas fa-download text-amber-400" />
          <span>Baixar ZIP do Projeto Completo</span>
        </a>
      </div>

      <button
        type="button"
        onClick={onLogout}
        className="w-full py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
      >
        <i className="fas fa-sign-out-alt" /> Encerrar Sessão neste Dispositivo
      </button>
    </section>
  );
};
