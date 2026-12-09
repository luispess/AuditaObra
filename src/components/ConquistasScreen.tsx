import React, { useState } from 'react';
import { GamificationProfileResponse } from '../types/copiloto';
import { apiRequest, downloadBlob } from '../services/apiClient';

interface ConquistasScreenProps {
  data: GamificationProfileResponse | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onGoBack: () => void;
  onOpenProfile?: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function formatBRL(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

export const ConquistasScreen: React.FC<ConquistasScreenProps> = ({
  data,
  loading,
  onRefresh,
  onGoBack,
  onOpenProfile,
  onNotify,
}) => {
  const [showFullRanking, setShowFullRanking] = useState(false);
  const [showReferralModal, setShowReferralModal] = useState(false);
  const [colleagueName, setColleagueName] = useState('');
  const [colleagueContact, setColleagueContact] = useState('');
  const [submittingRef, setSubmittingRef] = useState(false);
  const [mascotFailed, setMascotFailed] = useState(false);

  const handleCopyCode = async () => {
    const code = data?.user.referral_code || 'MARIANA-AUDITIA';
    try {
      await navigator.clipboard.writeText(code);
      onNotify(`Código ${code} copiado para a área de transferência!`, 'success');
    } catch {
      onNotify(`Seu código de indicação é ${code}`, 'info');
    }
  };

  const handleSubmitReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colleagueName.trim() || !colleagueContact.trim()) return;
    setSubmittingRef(true);
    try {
      await apiRequest('/api/gamification/referrals', {
        method: 'POST',
        body: JSON.stringify({
          colleagueName: colleagueName.trim(),
          colleagueContact: colleagueContact.trim(),
        }),
      });
      setColleagueName('');
      setColleagueContact('');
      setShowReferralModal(false);
      await onRefresh();
      onNotify('Indicação registrada! +200 XP adicionados ao seu perfil!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao registrar indicação.', 'error');
    } finally {
      setSubmittingRef(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="screen-loading">
        <i className="fas fa-circle-notch fa-spin" />
        <p>Carregando suas conquistas...</p>
      </div>
    );
  }

  const user = data?.user;
  const xpPct = data?.xpPercent ?? 82;
  const challenges = data?.challenges || [];
  const badges = data?.badges || [];
  const rewards = data?.rewards || [];
  const ranking = data?.ranking || [];
  const nextConquests = data?.nextConquests || [];

  return (
    <div className="screen-shell">
      <header className="detail-header">
        <button type="button" className="icon-btn icon-btn-dark" onClick={onGoBack} aria-label="Voltar">
          <i className="fas fa-chevron-left" />
        </button>
        <div className="header-title-area">
          <h2>Minhas Conquistas 🏆</h2>
        </div>
        <button
          type="button"
          className="icon-btn icon-btn-dark"
          onClick={() => setShowFullRanking(true)}
          aria-label="Ranking completo"
        >
          <i className="fas fa-ellipsis-h" />
        </button>
      </header>

      <div className="content-scroll">
        {/* Perfil Topo */}
        <div className="profile-top-row">
          <button
            type="button"
            className="profile-pill profile-pill-btn"
            onClick={() => onOpenProfile?.()}
            title="Abrir Meu Perfil"
          >
            <div className="profile-pill-avatar">👩🏻‍💼</div>
            <div style={{ textAlign: 'left' }}>
              <span>{user?.name || 'Mariana Silva'}</span>
              <small>
                Nível {user?.level ?? 4} • {user?.role || 'Mestre dos Recibos'} 🥇
              </small>
            </div>
          </button>

          {!mascotFailed ? (
            <img
              src="/src/assets/images/copiloto_mascot_1796812189072.jpg"
              alt="Mascote Copiloto IA"
              referrerPolicy="no-referrer"
              className="mascot-img"
              onError={() => setMascotFailed(true)}
            />
          ) : (
            <div className="mascot-fallback">
              <i className="fas fa-robot" />
            </div>
          )}
        </div>

        {/* Level Card */}
        <div className="level-card">
          <h3>Nível {user?.level ?? 4} • Organização Nota 10! 🚀</h3>
          <p>
            {user?.level_xp ?? 820} / {user?.next_level_xp ?? 1000} XP para o Nível {(user?.level ?? 4) + 1} (Mestre Auditor)
          </p>

          <div className="xp-bar-container">
            <div className="xp-bar-fill" style={{ width: `${xpPct}%` }}>
              <span className="xp-badge">{xpPct}%</span>
            </div>
          </div>

          <div className="level-stats">
            <div className="stat-box">
              <i className="fas fa-medal" />
              <div>
                <h4>{(user?.xp_total ?? 3250).toLocaleString('pt-BR')}</h4>
                <p>XP Totais</p>
              </div>
            </div>
            <div className="stat-box">
              <i className="fas fa-shield-alt" />
              <div>
                <h4>{formatBRL(user?.saved_month ?? 1150)}</h4>
                <p>Economizados</p>
              </div>
            </div>
            <div className="stat-box">
              <i className="fas fa-bolt" />
              <div>
                <h4>{user?.streak_days ?? 42} Dias</h4>
                <p>de Streak</p>
              </div>
            </div>
          </div>
        </div>

        {/* Desafios da Semana */}
        <div className="section-title-compact">Desafios da Semana (Ganha XP) ⚡</div>

        {challenges.map((ch) => {
          const pct = Math.min(100, Math.round((ch.current / ch.target) * 100));
          return (
            <div key={ch.id} className="challenge-card">
              <div className="challenge-header">
                <div className="challenge-title">
                  <span style={{ fontSize: 16 }}>{ch.emoji}</span>
                  <div>
                    <h4>{ch.title}</h4>
                    <p>{ch.desc}</p>
                  </div>
                </div>
                <div className={`challenge-reward ${ch.completed ? 'green' : ''}`}>{ch.rewardText}</div>
              </div>
              <div className="progress-bg">
                <div
                  className={`progress-fill-sm ${ch.barColor === 'blue' ? 'blue' : ''}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="challenge-footer">
                <span>
                  {ch.current} / {ch.target} {ch.completed ? 'concluídos' : ch.id === 'c2' ? 'comprovantes' : 'envios'}
                </span>
              </div>
            </div>
          );
        })}

        {/* Medalhas */}
        <div className="section-title-compact">
          Medalhas &amp; Emblemas Conquistados ({data?.badgesSummary.unlocked ?? 8}/{data?.badgesSummary.total ?? 12}) 🏅
        </div>

        <div className="badges-grid">
          {badges.map((b) => (
            <div key={b.id} className="badge-item" style={!b.unlocked ? { opacity: 0.7 } : undefined}>
              <div className={`badge-icon ${b.color}`}>
                <i className={`fas ${b.icon}`} />
              </div>
              <h4>{b.title}</h4>
              <p>{b.desc}</p>
              <span className={!b.unlocked ? 'locked' : ''}>{b.statusLabel}</span>
            </div>
          ))}
        </div>

        {/* Recompensas */}
        <div className="section-title-compact">Recompensas &amp; Benefícios 🎁</div>

        {rewards.map((rw) => (
          <div key={rw.id} className={`reward-card ${rw.theme}`}>
            <div className="reward-header">
              <i
                className={`fas ${rw.icon}`}
                style={{
                  color:
                    rw.theme === 'r1' ? 'var(--red)' : rw.theme === 'r2' ? '#d67e10' : 'var(--green)',
                }}
              />
              <h4>{rw.title}</h4>
            </div>
            {rw.theme === 'r2' ? (
              <div className="reward-desc reward-desc-col">
                <span>
                  Desbloqueie no Nível {(user?.level ?? 4) + 1} • Falta{' '}
                  {Math.max(0, (user?.next_level_xp ?? 1000) - (user?.level_xp ?? 820))} XP
                </span>
                <div className="reward-progress-row">
                  <div className="progress-bg" style={{ marginBottom: 0 }}>
                    <div
                      className="progress-fill-sm"
                      style={{ width: `${xpPct}%`, background: '#d67e10' }}
                    />
                  </div>
                  <span>{xpPct}%</span>
                </div>
              </div>
            ) : (
              <div className="reward-desc">
                <span>
                  {rw.desc}
                  {rw.status ? (
                    <>
                      {' '}
                      • <strong>{rw.status}</strong>
                    </>
                  ) : null}
                </span>
                {rw.downloadable && (
                  <button
                    type="button"
                    className="btn-download"
                    onClick={() =>
                      downloadBlob('/api/gamification/seal', 'selo_operacao_auditada_ia.svg')
                        .then(() => onNotify('Selo digital baixado!', 'success'))
                        .catch((e) => onNotify(e.message, 'error'))
                    }
                  >
                    Baixar Selo <i className="fas fa-download" />
                  </button>
                )}
              </div>
            )}
          </div>
        ))}

        {/* Ranking */}
        <div className="section-title-compact">Ranking de Organização do Nicho 🏆</div>
        <p className="section-sub-hint">Top profissionais da região (Gestão de Obras)</p>

        <div className="ranking-list">
          {ranking.slice(0, 4).map((rk) => (
            <div key={rk.name} className={`rank-item ${rk.isCurrentUser ? 'highlight' : ''}`}>
              <div className="rank-user">
                <span className={`rank-position ${rk.medal !== 'none' ? rk.medal : ''}`}>
                  {rk.medal === 'gold' ? (
                    <i className="fas fa-trophy" />
                  ) : rk.medal === 'silver' || rk.medal === 'bronze' ? (
                    <i className="fas fa-medal" />
                  ) : (
                    rk.position
                  )}
                </span>
                <div>
                  {rk.position}º • {rk.name}
                  {rk.badge && <span className="rank-badge">{rk.badge}</span>}
                </div>
              </div>
              <div
                className="rank-stats"
                style={rk.isCurrentUser ? { color: 'var(--green)', fontWeight: 600 } : undefined}
              >
                {rk.xp} XP • {rk.streak} dias
              </div>
            </div>
          ))}

          <button type="button" className="btn-view-full" onClick={() => setShowFullRanking(true)}>
            Ver Ranking Completo &amp; Ligas <i className="fas fa-arrow-right" />
          </button>
        </div>

        {/* Impacto Acumulado */}
        <div className="section-title-compact">Impacto Acumulado no Negócio 📊</div>
        <p className="section-sub-hint">O que você conquistou desde que começou</p>

        <div className="impact-grid">
          <div className="impact-card">
            <div className="impact-icon">
              <i className="far fa-clock" />
            </div>
            <div className="impact-info">
              <h4>{user?.hours_saved ?? 28} horas</h4>
              <p>salvas de burocracia</p>
            </div>
          </div>
          <div className="impact-card">
            <div className="impact-icon" style={{ color: 'var(--green)' }}>
              <i className="fas fa-shield-alt" />
            </div>
            <div className="impact-info">
              <h4>{formatBRL(user?.saved_total ?? 3250)}</h4>
              <p>protegidos em fraudes</p>
            </div>
          </div>
          <div className="impact-card full">
            <div className="impact-icon" style={{ color: 'var(--orange)' }}>
              <i className="fas fa-file-invoice" />
            </div>
            <div className="impact-info">
              <h4>{user?.notes_organized ?? 314} notas organizadas</h4>
              <p>100% categorizadas para o contador</p>
            </div>
          </div>
        </div>

        {/* Indique e Ganhe */}
        <div className="section-title-compact">Indique e Ganhe 🤝</div>
        <div className="referral-card">
          <h3>Indique um colega e ganhe 1 Mês Grátis! 🎁</h3>
          <p>
            Para cada profissional que se cadastrar, você ganha 30 dias grátis + 200 XP e ele ganha 15% de desconto.
          </p>

          <div className="code-box">
            <span>Código: {user?.referral_code || 'MARIANA-AUDITIA'}</span>
            <button type="button" onClick={handleCopyCode}>
              Copiar <i className="far fa-copy" />
            </button>
          </div>

          <button type="button" className="btn-share" onClick={() => setShowReferralModal(true)}>
            <i className="fab fa-whatsapp" /> Indicar Colega &amp; Ganhar +200 XP
          </button>
        </div>

        {/* Próximas Conquistas */}
        <div className="section-title-compact">Próximas Conquistas em Breve 🔒</div>
        <div className="next-grid">
          {nextConquests.map((nc) => (
            <div key={nc.title} className="next-card">
              <i className={`fas ${nc.icon}`} />
              <h4>{nc.title}</h4>
              <p>{nc.desc}</p>
            </div>
          ))}
        </div>

        {/* Chat Bubble IA */}
        <div className="chat-bubble">
          <div className="avatar">
            <i className="fas fa-robot" />
          </div>
          <p>
            <strong>Copiloto IA:</strong> &ldquo;Você está no Top 3 da semana! Continue auditando para chegar no Top
            1! 🏆&rdquo;
          </p>
        </div>
      </div>

      {/* Modal: Ranking Completo */}
      {showFullRanking && (
        <div className="modal-overlay active" onClick={() => setShowFullRanking(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h2>Liga Ouro • Gestão de Obras 🏆</h2>
            <div className="project-pick-list">
              {ranking.map((rk) => (
                <div key={rk.name} className={`rank-item ${rk.isCurrentUser ? 'highlight' : ''}`}>
                  <div className="rank-user">
                    <span className={`rank-position ${rk.medal !== 'none' ? rk.medal : ''}`}>
                      {rk.position}º
                    </span>
                    <span style={{ textAlign: 'left' }}>{rk.name}</span>
                  </div>
                  <span className="rank-stats">{rk.xp} XP</span>
                </div>
              ))}
            </div>
            <button type="button" className="btn-close" onClick={() => setShowFullRanking(false)}>
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* Modal: Registrar Indicação */}
      {showReferralModal && (
        <div className="modal-overlay active" onClick={() => setShowReferralModal(false)}>
          <div className="modal-content modal-form" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">
              <i className="fas fa-gift" />
            </div>
            <h2>Indicar Profissional (+200 XP)</h2>
            <form onSubmit={handleSubmitReferral} className="form-stack">
              <label className="form-label">
                Nome do Colega
                <input
                  type="text"
                  required
                  placeholder="Ex: Eng. Marcos Almeida"
                  value={colleagueName}
                  onChange={(e) => setColleagueName(e.target.value)}
                />
              </label>
              <label className="form-label">
                WhatsApp ou E-mail
                <input
                  type="text"
                  required
                  placeholder="(11) 99999-0000"
                  value={colleagueContact}
                  onChange={(e) => setColleagueContact(e.target.value)}
                />
              </label>
              <div className="modal-btn-row">
                <button type="button" className="btn-secondary-modal" onClick={() => setShowReferralModal(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn-close" disabled={submittingRef}>
                  {submittingRef ? 'Enviando...' : 'Confirmar Indicação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
