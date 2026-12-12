import React, { useState } from 'react';
import { GamificationProfileResponse } from '../types/copiloto';
import { apiRequest, downloadAuthenticatedFile } from '../services/apiClient';

interface ConquistasScreenProps {
  data: GamificationProfileResponse | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onOpenProfile: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const ConquistasScreen: React.FC<ConquistasScreenProps> = ({
  data,
  loading,
  onRefresh,
  onOpenProfile,
  onNotify,
}) => {
  const [colleagueName, setColleagueName] = useState('');
  const [colleagueContact, setColleagueContact] = useState('');
  const [sendingRef, setSendingRef] = useState(false);

  const handleReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colleagueName.trim() || !colleagueContact.trim()) {
      onNotify('Preencha nome e contato do colega para ganhar +200 XP.', 'error');
      return;
    }
    setSendingRef(true);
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
      await onRefresh();
      onNotify('Indicação registrada! +200 XP creditados.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao registrar indicação.', 'error');
    } finally {
      setSendingRef(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-slate-500 gap-3">
        <i className="fas fa-circle-notch fa-spin text-2xl text-emeraldDeep" />
        <span className="text-xs font-semibold">Carregando conquistas e XP...</span>
      </div>
    );
  }

  const user = data?.user;
  const level = user?.level ?? 7;
  const levelXp = user?.level_xp ?? 4280;
  const nextLevelXp = user?.next_level_xp ?? 5000;
  const xpPct = data?.xpPercent ?? Math.min(100, Math.round((levelXp / Math.max(1, nextLevelXp)) * 100));
  const streakDays = user?.streak_days ?? 45;
  const badges = data?.badges || [];
  const challenges = data?.challenges || [];

  return (
    <section className="tab-screen space-y-4">
      {/* Card de Nível */}
      <div className="hero-gradient rounded-2xl p-4 text-white shadow-lg">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-slate-950 text-xl shadow-md shrink-0">
              <i className="fas fa-crown" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase tracking-wider text-amber-300 font-bold">
                Governança &amp; Rigor
              </span>
              <h2 className="font-display font-bold text-base truncate">
                Auditor Mestre • Nível {level}
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                {user?.name || 'Auditor'} • Top 3% em conformidade fiscal
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenProfile}
            className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-[10px] font-bold text-white border border-white/20 shrink-0 cursor-pointer"
          >
            Perfil
          </button>
        </div>

        {/* Barra de XP */}
        <div className="bg-slate-950/40 rounded-xl p-3 border border-white/10 mb-3">
          <div className="flex justify-between text-[11px] font-semibold mb-1.5">
            <span className="text-slate-300">
              Progresso para Nível {level + 1} (Auditor Sênior)
            </span>
            <span className="font-mono text-amber-300">
              {levelXp} / {nextLevelXp} XP
            </span>
          </div>
          <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-amber-400 via-emeraldBrand to-teal-300 rounded-full transition-all duration-500"
              style={{ width: `${xpPct}%` }}
            />
          </div>
        </div>

        {/* Contador de Dias sem Glosa */}
        <div className="flex items-center justify-between bg-white/10 rounded-xl px-3.5 py-2.5 border border-white/15">
          <div className="flex items-center gap-2.5">
            <i className="fas fa-shield-heart text-emerald-300 text-base" />
            <div>
              <div className="text-xs font-bold text-white">{streakDays} dias blindados</div>
              <div className="text-[10px] text-slate-300">
                Sequência recorde sem pagamentos indevidos
              </div>
            </div>
          </div>
          <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-500/25 text-emerald-200 border border-emerald-400/30 shrink-0">
            STREAK 🔥
          </span>
        </div>
      </div>

      {/* Grid de Medalhas Interativas */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-display font-bold text-xs text-slate-900">
            Medalhas de Auditoria
          </h3>
          <span className="text-[10px] font-semibold text-slate-500">
            {data?.badgesSummary.unlocked ?? 0}/{data?.badgesSummary.total ?? badges.length} desbloqueadas
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {badges.map((b) => {
            const colorClass = !b.unlocked
              ? 'bg-slate-100 text-slate-400 border-slate-200'
              : b.color === 'gold'
              ? 'bg-amber-50 text-amber-600 border-amber-200'
              : 'bg-emerald-50 text-emerald-600 border-emerald-200';
            return (
              <div
                key={b.id}
                onClick={() =>
                  onNotify(
                    `${b.unlocked ? 'Medalha Desbloqueada' : 'Meta em Progresso'}: ${b.title} (${b.statusLabel})`,
                    b.unlocked ? 'success' : 'info'
                  )
                }
                className={`fintech-card p-3 cursor-pointer ${b.unlocked ? '' : 'opacity-75'}`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div
                    className={`w-9 h-9 rounded-xl border flex items-center justify-center text-sm ${colorClass}`}
                  >
                    <i className={`fas ${b.unlocked ? b.icon : 'fa-lock'}`} />
                  </div>
                  <span
                    className={`font-mono text-[9.5px] font-bold px-2 py-0.5 rounded-full ${
                      b.unlocked
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {b.statusLabel}
                  </span>
                </div>
                <h4 className="font-display font-bold text-xs text-slate-900 leading-snug">
                  {b.title}
                </h4>
                <p className="text-[10px] text-slate-500 mt-1 leading-relaxed">{b.desc}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Desafios Ativos */}
      {challenges.length > 0 && (
        <div className="fintech-card p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-xs text-slate-900">
              Desafios de Blindagem
            </h3>
            <button
              type="button"
              onClick={async () => {
                try {
                  await downloadAuthenticatedFile('/api/gamification/seal', 'selo_operacao_auditada_ia.svg');
                  await onRefresh();
                  onNotify('Selo Digital SVG salvo no Cloudflare R2 e baixado!', 'success');
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Erro ao gerar selo.', 'error');
                }
              }}
              className="text-[10.5px] font-bold text-emeraldDeep hover:underline flex items-center gap-1 cursor-pointer"
            >
              <i className="fas fa-award" /> Baixar Selo SVG
            </button>
          </div>
          {challenges.map((ch) => {
            const chPct = Math.min(100, Math.round((ch.current / Math.max(1, ch.target)) * 100));
            return (
              <div key={ch.id} className="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                <div className="flex justify-between items-center text-[11px] mb-1">
                  <span className="font-bold text-slate-800">
                    {ch.emoji} {ch.title}
                  </span>
                  <span className="font-mono text-[10px] font-bold text-emeraldDeep">
                    {ch.rewardText}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emeraldDeep rounded-full"
                    style={{ width: `${chPct}%` }}
                  />
                </div>
                <div className="text-[9.5px] text-slate-500 mt-1">
                  {ch.current}/{ch.target} • {ch.desc}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Indicar Colega (+200 XP) */}
      <div className="fintech-card p-3.5">
        <h3 className="font-display font-bold text-xs text-slate-900 mb-1">
          Indicar Engenheiro ou Gestor (+200 XP)
        </h3>
        <p className="text-[10px] text-slate-500 mb-2.5">
          Código: <span className="font-mono font-bold text-emeraldDeep">{user?.referral_code || 'AUDITA200'}</span>
        </p>
        <form onSubmit={handleReferral} className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Nome do colega"
              value={colleagueName}
              onChange={(e) => setColleagueName(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs focus:outline-none focus:border-emeraldBrand"
            />
            <input
              type="text"
              placeholder="WhatsApp ou E-mail"
              value={colleagueContact}
              onChange={(e) => setColleagueContact(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs focus:outline-none focus:border-emeraldBrand"
            />
          </div>
          <button
            type="submit"
            disabled={sendingRef}
            className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-tealDeep text-white font-bold text-xs cursor-pointer"
          >
            {sendingRef ? 'Registrando...' : 'Enviar Indicação & Ganhar +200 XP'}
          </button>
        </form>
      </div>
    </section>
  );
};
