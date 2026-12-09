import React, { useEffect, useRef, useState } from 'react';
import { ProfileResponse } from '../types/copiloto';
import { apiRequest } from '../services/apiClient';

interface PerfilScreenProps {
  data: ProfileResponse | null;
  loading: boolean;
  onProfileSaved: (updated: ProfileResponse) => void;
  onRefresh: () => Promise<void>;
  onGoBack: () => void;
  onLogout: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const ROLE_OPTIONS = [
  'Arquiteta(o) & Urbanista',
  'Engenheiro(a) / Mestre de Obras',
  'Corretor(a) de Imóveis',
  'Gestor(a) / Proprietário',
  'Mestre dos Recibos',
  'Gestor(a) de Obras',
];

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
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState('Mariana Silva');
  const [role, setRole] = useState('Arquiteta(o) & Urbanista');
  const [professionalDoc, setProfessionalDoc] = useState('');
  const [phone, setPhone] = useState('(11) 98765-4321');
  const [pixType, setPixType] = useState('CPF/CNPJ');
  const [pixKey, setPixKey] = useState('');
  const [reportSignature, setReportSignature] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');

  const [ruleScheduled, setRuleScheduled] = useState(true);
  const [ruleDuplicate, setRuleDuplicate] = useState(true);
  const [ruleCnpj, setRuleCnpj] = useState(true);

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data) return;
    setName(data.user.name || 'Mariana Silva');
    setRole(data.user.role || 'Arquiteta(o) & Urbanista');
    setProfessionalDoc(data.user.professional_doc || '');
    setPhone(data.user.phone || '(11) 98765-4321');
    setPixType(data.user.pix_type || 'CPF/CNPJ');
    setPixKey(data.user.pix_key || '');
    setReportSignature(data.user.report_signature || `Atenciosamente, ${data.user.name} • AuditaObra`);
    setAvatarUrl(data.user.avatar_url || '');

    setRuleScheduled(data.rules.block_scheduled_pix !== 0);
    setRuleDuplicate(data.rules.detect_duplicate_notes !== 0);
    setRuleCnpj(data.rules.check_cnpj_cnae !== 0);
  }, [data]);

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      onNotify('Escolha uma imagem PNG, JPG ou WEBP para sua foto de perfil.', 'error');
      e.target.value = '';
      return;
    }
    if (file.size > 400 * 1024) {
      onNotify('A foto deve ter no máximo 400 KB.', 'error');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarUrl(reader.result);
        onNotify('Foto carregada! Clique em "Salvar Alterações do Perfil" para confirmar.', 'info');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onNotify('Informe seu nome ou nome do escritório.', 'error');
      return;
    }
    setSaving(true);
    try {
      const updated = await apiRequest<ProfileResponse>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name: name.trim(),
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

  if (loading && !data) {
    return (
      <div className="screen-loading">
        <i className="fas fa-circle-notch fa-spin" />
        <p>Carregando seu perfil...</p>
      </div>
    );
  }

  const roleChoices = ROLE_OPTIONS.includes(role) ? ROLE_OPTIONS : [role, ...ROLE_OPTIONS];
  const linkedChannelText = phone ? `WhatsApp Vinculado • ${phone}` : `E-mail Vinculado • ${data?.user.email || ''}`;

  return (
    <div className="screen-shell">
      <input
        ref={photoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden-file-input"
        onChange={handlePhotoSelect}
      />

      {/* CABEÇALHO DO PERFIL */}
      <header className="profile-header">
        <div className="top-nav-row">
          <button
            type="button"
            className="icon-circle-btn"
            onClick={onGoBack}
            title="Voltar ao Início"
            aria-label="Voltar ao Início"
          >
            <i className="fas fa-arrow-left" />
          </button>
          <span className="header-title">Meu Perfil</span>
          <button
            type="button"
            className="icon-circle-btn"
            onClick={onLogout}
            title="Sair da Conta"
            aria-label="Sair da Conta"
          >
            <i className="fas fa-sign-out-alt" />
          </button>
        </div>

        <div className="user-summary">
          <button
            type="button"
            className="avatar-box avatar-box-btn"
            onClick={() => photoInputRef.current?.click()}
            title="Alterar foto do perfil"
            aria-label="Alterar foto do perfil"
          >
            {avatarUrl ? (
              <img src={avatarUrl} alt={name} className="avatar-box-img" />
            ) : (
              <span>{getInitials(name)}</span>
            )}
            <span className="avatar-camera-pin">
              <i className="fas fa-camera" />
            </span>
          </button>
          <div className="user-meta">
            <h2>{name || 'Mariana Silva'}</h2>
            <p>{role || 'Arquiteta & Gestora de Obra'}</p>
            <span className="status-pill">
              <i className="fas fa-shield-alt" /> {linkedChannelText}
            </span>
          </div>
        </div>
      </header>

      {/* FORMULÁRIO DE CONFIGURAÇÕES */}
      <main className="profile-body">
        <form onSubmit={handleSaveProfile}>
          {/* 1. IDENTIDADE PROFISSIONAL */}
          <section className="section-card">
            <div className="card-header">
              <i className="fas fa-id-badge" style={{ background: 'var(--green-light)', color: 'var(--green)' }} />
              <h3>Dados Profissionais</h3>
            </div>

            <div className="field-group">
              <label htmlFor="prof-name">Nome Completo ou Nome do Escritório</label>
              <input
                type="text"
                id="prof-name"
                className="field-control"
                placeholder="Ex: Mariana Silva Arquitetura"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="two-cols">
              <div className="field-group">
                <label htmlFor="prof-role">Especialidade</label>
                <select
                  id="prof-role"
                  className="field-control"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                >
                  {roleChoices.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="prof-doc">CAU / CREA / CRECI</label>
                <input
                  type="text"
                  id="prof-doc"
                  className="field-control"
                  placeholder="Opcional"
                  value={professionalDoc}
                  onChange={(e) => setProfessionalDoc(e.target.value)}
                />
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="prof-whatsapp">WhatsApp de Envio de Recibos</label>
              <input
                type="tel"
                id="prof-whatsapp"
                className="field-control"
                placeholder="(11) 98765-4321"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
          </section>

          {/* 2. REEMBOLSO E ASSINATURA */}
          <section className="section-card">
            <div className="card-header">
              <i className="fas fa-wallet" style={{ background: 'var(--blue-light)', color: 'var(--blue)' }} />
              <h3>Reembolso &amp; Prestação de Contas</h3>
            </div>

            <div className="two-cols">
              <div className="field-group">
                <label htmlFor="pix-type">Tipo de Chave PIX</label>
                <select
                  id="pix-type"
                  className="field-control"
                  value={pixType}
                  onChange={(e) => setPixType(e.target.value)}
                >
                  <option value="CPF/CNPJ">CPF / CNPJ</option>
                  <option value="Celular">Celular</option>
                  <option value="E-mail">E-mail</option>
                  <option value="Aleatória">Chave Aleatória</option>
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="pix-key">Sua Chave PIX Padrão</label>
                <input
                  type="text"
                  id="pix-key"
                  className="field-control"
                  placeholder="Para receber reembolsos"
                  value={pixKey}
                  onChange={(e) => setPixKey(e.target.value)}
                />
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="report-signature">Assinatura Automática nos Relatórios</label>
              <input
                type="text"
                id="report-signature"
                className="field-control"
                placeholder="Ex: Atenciosamente, Mariana Silva • AuditaObra"
                value={reportSignature}
                onChange={(e) => setReportSignature(e.target.value)}
              />
            </div>
          </section>

          {/* 3. REGRAS DE AUDITORIA FORENSE */}
          <section className="section-card">
            <div className="card-header">
              <i className="fas fa-robot" style={{ background: 'var(--orange-light)', color: '#D35400' }} />
              <h3>Regras do Copiloto Auditor</h3>
            </div>

            <div className="profile-toggle-row">
              <div className="toggle-info">
                <h4>Bloquear PIX Agendado</h4>
                <p>Sinaliza alerta crítico se o comprovante for agendamento</p>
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

            <div className="profile-toggle-row">
              <div className="toggle-info">
                <h4>Detectar Nota Duplicada</h4>
                <p>Compara hash digital e valor para impedir cobrança dupla</p>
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

            <div className="profile-toggle-row">
              <div className="toggle-info">
                <h4>Validar CNPJ na Receita</h4>
                <p>Verifica se o fornecedor está ativo e no CNAE compatível</p>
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
          </section>

          <button type="submit" className="btn-save" disabled={saving}>
            <i className={`fas ${saving ? 'fa-spinner fa-spin' : 'fa-check'}`} />{' '}
            {saving ? 'Salvando no banco...' : 'Salvar Alterações do Perfil'}
          </button>

          {avatarUrl && (
            <button
              type="button"
              className="btn-remove-photo"
              onClick={() => setAvatarUrl('')}
            >
              <i className="fas fa-user-circle" /> Restaurar Iniciais Padrão
            </button>
          )}

          <button type="button" className="btn-logout" onClick={onLogout}>
            <i className="fas fa-sign-out-alt" /> Encerrar Sessão neste Celular
          </button>
        </form>
      </main>
    </div>
  );
};
