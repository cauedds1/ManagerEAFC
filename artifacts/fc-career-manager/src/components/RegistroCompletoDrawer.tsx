import { useState } from "react";
import { createPortal } from "react-dom";
import type { PlayerMatchStats } from "@/types/match";
import { StatScanner } from "./StatScanner";

interface Props {
  playerName: string;
  isGK: boolean;
  stats: PlayerMatchStats;
  onUpdate: (patch: Partial<PlayerMatchStats>) => void;
  onClose: () => void;
  onNextPlayer?: () => void;
}

type DrawerTab = "resumo" | "posse" | "finalizacoes" | "passes" | "defesa" | "gl";

function NumericField({
  label,
  value,
  onChange,
  isPct,
  isDecimal,
}: {
  label: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  isPct?: boolean;
  isDecimal?: boolean;
}) {
  return (
    <div className="flex items-center gap-2 py-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
      <span className="text-white/50 text-xs flex-1 leading-snug">{label}</span>
      <div className="flex items-center gap-1 flex-shrink-0">
        <input
          type="number"
          step={isDecimal ? "0.1" : "1"}
          min={0}
          max={isPct ? 100 : undefined}
          value={value ?? ""}
          onChange={(e) => {
            const v = e.target.value === "" ? undefined : parseFloat(e.target.value);
            onChange(isPct && v != null ? Math.min(100, v) : v);
          }}
          placeholder="—"
          className="w-16 text-right text-xs font-semibold bg-transparent text-white focus:outline-none"
          style={{ borderBottom: "1px solid rgba(255,255,255,0.12)" }}
        />
        {isPct && <span className="text-white/30 text-xs">%</span>}
      </div>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-white/30 text-[10px] font-bold uppercase tracking-widest pt-3 pb-1 first:pt-0">
      {children}
    </p>
  );
}

function ResumoTab({ stats, onUpdate }: { stats: PlayerMatchStats; onUpdate: (p: Partial<PlayerMatchStats>) => void }) {
  return (
    <div>
      <SectionTitle>Geral</SectionTitle>
      <NumericField label="Assistências" value={stats.assists} onChange={(v) => onUpdate({ assists: v })} />
      <NumericField label="Finalizações" value={stats.shots} onChange={(v) => onUpdate({ shots: v })} />
      <NumericField label="Precisão nas finalizações (%)" value={stats.shotsOnTargetPct} onChange={(v) => onUpdate({ shotsOnTargetPct: v })} isPct />
      <NumericField label="Passes" value={stats.passes} onChange={(v) => onUpdate({ passes: v })} />
      <NumericField label="Precisão nos passes (%)" value={stats.passAccuracy} onChange={(v) => onUpdate({ passAccuracy: v })} isPct />
      <NumericField label="Dribles" value={stats.dribbles} onChange={(v) => onUpdate({ dribbles: v })} />
      <NumericField label="Taxa de dribles certos (%)" value={stats.dribblesShortPct} onChange={(v) => onUpdate({ dribblesShortPct: v })} isPct />
      <SectionTitle>Disputas & Faltas</SectionTitle>
      <NumericField label="Divididas" value={stats.dividasTotal} onChange={(v) => onUpdate({ dividasTotal: v })} />
      <NumericField label="Taxa de divididas ganhas (%)" value={stats.dividasTotalWonPct} onChange={(v) => onUpdate({ dividasTotalWonPct: v })} isPct />
      <NumericField label="Impedimentos" value={stats.offsides} onChange={(v) => onUpdate({ offsides: v })} />
      <NumericField label="Faltas cometidas" value={stats.foulsCommitted} onChange={(v) => onUpdate({ foulsCommitted: v })} />
      <NumericField label="Faltas sofridas" value={stats.foulsSuffered} onChange={(v) => onUpdate({ foulsSuffered: v })} />
      <SectionTitle>Posse & Distância</SectionTitle>
      <NumericField label="Perdas de posse de bola" value={stats.ballLosses} onChange={(v) => onUpdate({ ballLosses: v })} />
      <NumericField label="Minutos jogados" value={stats.minutesPlayed} onChange={(v) => onUpdate({ minutesPlayed: v })} />
      <NumericField label="Distância percorrida (km)" value={stats.distanceDribbled} onChange={(v) => onUpdate({ distanceDribbled: v })} isDecimal />
    </div>
  );
}

function PosseTab({ stats, onUpdate }: { stats: PlayerMatchStats; onUpdate: (p: Partial<PlayerMatchStats>) => void }) {
  return (
    <div>
      <SectionTitle>Geral</SectionTitle>
      <NumericField label="Posse de bola (%)" value={stats.possession} onChange={(v) => onUpdate({ possession: v })} isPct />
      <NumericField label="Dribles" value={stats.dribbles} onChange={(v) => onUpdate({ dribbles: v })} />
      <NumericField label="Dribles completos" value={stats.dribblesShort} onChange={(v) => onUpdate({ dribblesShort: v })} />
      <NumericField label="Taxa de dribles certos (%)" value={stats.dribblesShortPct} onChange={(v) => onUpdate({ dribblesShortPct: v })} isPct />
      <NumericField label="Distância conduzida (km)" value={stats.distanceDribbled} onChange={(v) => onUpdate({ distanceDribbled: v })} isDecimal />
      <NumericField label="Divididas perdidas" value={stats.tacklesLost} onChange={(v) => onUpdate({ tacklesLost: v })} />
      <NumericField label="Escanteios conquistados" value={stats.cornersWon} onChange={(v) => onUpdate({ cornersWon: v })} />
      <NumericField label="Faltas sofridas" value={stats.foulsSuffered} onChange={(v) => onUpdate({ foulsSuffered: v })} />
      <NumericField label="Pênaltis sofridos" value={stats.penaltiesSuffered} onChange={(v) => onUpdate({ penaltiesSuffered: v })} />
      <NumericField label="Assistências de dribles" value={stats.dribbleAssists} onChange={(v) => onUpdate({ dribbleAssists: v })} />
      <SectionTitle>Tipo de Condução</SectionTitle>
      <NumericField label="Condução normal (%)" value={stats.conductionNormalPct} onChange={(v) => onUpdate({ conductionNormalPct: v })} isPct />
      <NumericField label="Condução com proteção (%)" value={stats.conductionProtectedPct} onChange={(v) => onUpdate({ conductionProtectedPct: v })} isPct />
      <NumericField label="Condução lateral (%)" value={stats.conductionLateralPct} onChange={(v) => onUpdate({ conductionLateralPct: v })} isPct />
      <NumericField label="Condução agilidade (%)" value={stats.conductionAgilePct} onChange={(v) => onUpdate({ conductionAgilePct: v })} isPct />
    </div>
  );
}

function FinalizacoesTab({ stats, onUpdate }: { stats: PlayerMatchStats; onUpdate: (p: Partial<PlayerMatchStats>) => void }) {
  return (
    <div>
      <SectionTitle>Geral</SectionTitle>
      <NumericField label="Gols (sem pênalti)" value={stats.goalsNoPenalty} onChange={(v) => onUpdate({ goalsNoPenalty: v })} />
      <NumericField label="Gols esperados (sem pênalti)" value={stats.xGNoPenalty} onChange={(v) => onUpdate({ xGNoPenalty: v })} isDecimal />
      <NumericField label="Finalizações" value={stats.shots} onChange={(v) => onUpdate({ shots: v })} />
      <NumericField label="Certas" value={stats.shotsOnTarget} onChange={(v) => onUpdate({ shotsOnTarget: v })} />
      <NumericField label="Erradas" value={stats.shotsErradas} onChange={(v) => onUpdate({ shotsErradas: v })} />
      <NumericField label="Bloqueadas" value={stats.shotsBlocked} onChange={(v) => onUpdate({ shotsBlocked: v })} />
      <NumericField label="Precisão (%)" value={stats.shotsOnTargetPct} onChange={(v) => onUpdate({ shotsOnTargetPct: v })} isPct />
      <NumericField label="Gols de falta" value={stats.freeKickGoals} onChange={(v) => onUpdate({ freeKickGoals: v })} />
      <NumericField label="Gols de pênalti" value={stats.penaltyGoalsScored} onChange={(v) => onUpdate({ penaltyGoalsScored: v })} />
      <NumericField label="Assistências de finalizações" value={stats.shotAssists} onChange={(v) => onUpdate({ shotAssists: v })} />
      <SectionTitle>Tipo de Finalização</SectionTitle>
      <NumericField label="Normal" value={stats.shotTypeNormal} onChange={(v) => onUpdate({ shotTypeNormal: v })} />
      <NumericField label="Colocada" value={stats.shotTypeColocada} onChange={(v) => onUpdate({ shotTypeColocada: v })} />
      <NumericField label="Cabeçada" value={stats.shotTypeHeader} onChange={(v) => onUpdate({ shotTypeHeader: v })} />
    </div>
  );
}

function PassesTab({ stats, onUpdate }: { stats: PlayerMatchStats; onUpdate: (p: Partial<PlayerMatchStats>) => void }) {
  return (
    <div>
      <SectionTitle>Geral</SectionTitle>
      <NumericField label="Assistências" value={stats.assists} onChange={(v) => onUpdate({ assists: v })} />
      <NumericField label="Assistências esperadas" value={stats.expectedAssists} onChange={(v) => onUpdate({ expectedAssists: v })} isDecimal />
      <NumericField label="Pré-assistências" value={stats.preAssists} onChange={(v) => onUpdate({ preAssists: v })} />
      <NumericField label="Passes importantes" value={stats.keyPasses} onChange={(v) => onUpdate({ keyPasses: v })} />
      <NumericField label="Superações com passes" value={stats.passesWithDribbles} onChange={(v) => onUpdate({ passesWithDribbles: v })} />
      <NumericField label="Passes" value={stats.passes} onChange={(v) => onUpdate({ passes: v })} />
      <NumericField label="Certos" value={stats.shortPasses} onChange={(v) => onUpdate({ shortPasses: v })} />
      <NumericField label="Interceptados" value={stats.interceptedPasses} onChange={(v) => onUpdate({ interceptedPasses: v })} />
      <NumericField label="Precisão no passe (%)" value={stats.passAccuracy} onChange={(v) => onUpdate({ passAccuracy: v })} isPct />
      <NumericField label="Para impedimento" value={stats.forwardPasses} onChange={(v) => onUpdate({ forwardPasses: v })} />
      <SectionTitle>Cruzamentos</SectionTitle>
      <NumericField label="Tentativas de cruzamento" value={stats.crossAttempts} onChange={(v) => onUpdate({ crossAttempts: v })} />
      <NumericField label="Cruzamentos certos" value={stats.successfulCrosses} onChange={(v) => onUpdate({ successfulCrosses: v })} />
      <NumericField label="Cruzamentos bloqueados" value={stats.blockedCrosses} onChange={(v) => onUpdate({ blockedCrosses: v })} />
      <NumericField label="Precisão de cruzamentos certos (%)" value={stats.crossAccuracyPct} onChange={(v) => onUpdate({ crossAccuracyPct: v })} isPct />
      <SectionTitle>Sob Pressão</SectionTitle>
      <NumericField label="Total de passes sob pressão" value={stats.passesUnderPressure} onChange={(v) => onUpdate({ passesUnderPressure: v })} />
      <NumericField label="Passes certos sob pressão" value={stats.accuratePassesUnderPressure} onChange={(v) => onUpdate({ accuratePassesUnderPressure: v })} />
    </div>
  );
}

function DefesaTab({ stats, onUpdate }: { stats: PlayerMatchStats; onUpdate: (p: Partial<PlayerMatchStats>) => void }) {
  return (
    <div>
      <SectionTitle>Disputas em Pé</SectionTitle>
      <NumericField label="Divididas em pé" value={stats.standingTackles} onChange={(v) => onUpdate({ standingTackles: v })} />
      <NumericField label="Divididas em pé vencidas" value={stats.standingTacklesWon} onChange={(v) => onUpdate({ standingTacklesWon: v })} />
      <NumericField label="Taxa de divididas em pé vencidas (%)" value={stats.standingTackleWonPct} onChange={(v) => onUpdate({ standingTackleWonPct: v })} isPct />
      <SectionTitle>Carrinhos</SectionTitle>
      <NumericField label="Carrinhos" value={stats.slidingTackles} onChange={(v) => onUpdate({ slidingTackles: v })} />
      <NumericField label="Taxa de carrinhos certos (%)" value={stats.slidingTackleWonPct} onChange={(v) => onUpdate({ slidingTackleWonPct: v })} isPct />
      <SectionTitle>Outras</SectionTitle>
      <NumericField label="Interceptações" value={stats.interceptions} onChange={(v) => onUpdate({ interceptions: v })} />
      <NumericField label="Bloqueios" value={stats.defensiveBlocks} onChange={(v) => onUpdate({ defensiveBlocks: v })} />
      <NumericField label="Afastadas" value={stats.clearances} onChange={(v) => onUpdate({ clearances: v })} />
      <NumericField label="Impedimentos provocados" value={stats.forcedOffsides} onChange={(v) => onUpdate({ forcedOffsides: v })} />
      <SectionTitle>Duelos</SectionTitle>
      <NumericField label="Disputas no ataque" value={stats.attackDuels} onChange={(v) => onUpdate({ attackDuels: v })} />
      <NumericField label="Disputas no ataque vencidas" value={stats.attackDuelsWon} onChange={(v) => onUpdate({ attackDuelsWon: v })} />
      <NumericField label="Taxa de disputas no ataque vencidas (%)" value={stats.attackDuelWonPct} onChange={(v) => onUpdate({ attackDuelWonPct: v })} isPct />
      <NumericField label="Disputas na defesa" value={stats.defenseDuels} onChange={(v) => onUpdate({ defenseDuels: v })} />
      <NumericField label="Disputas na defesa vencidas" value={stats.defenseDuelsWon} onChange={(v) => onUpdate({ defenseDuelsWon: v })} />
      <NumericField label="Taxa de disputas na defesa vencidas (%)" value={stats.defenseDuelWonPct} onChange={(v) => onUpdate({ defenseDuelWonPct: v })} isPct />
    </div>
  );
}

function GLTab({ stats, onUpdate }: { stats: PlayerMatchStats; onUpdate: (p: Partial<PlayerMatchStats>) => void }) {
  return (
    <div>
      <SectionTitle>Geral</SectionTitle>
      <NumericField label="Finalizações contra" value={stats.shotsFaced} onChange={(v) => onUpdate({ shotsFaced: v })} />
      <NumericField label="Finalizações certas" value={stats.shotsOnTargetFaced} onChange={(v) => onUpdate({ shotsOnTargetFaced: v })} />
      <NumericField label="Defesas" value={stats.accurateSaves} onChange={(v) => onUpdate({ accurateSaves: v })} />
      <NumericField label="Gols sofridos" value={stats.goalsConceded} onChange={(v) => onUpdate({ goalsConceded: v })} />
      <NumericField label="Taxa de defesas (%)" value={stats.saveRatePct} onChange={(v) => onUpdate({ saveRatePct: v })} isPct />
      <NumericField label="Defesas de soco" value={stats.punchSaves} onChange={(v) => onUpdate({ punchSaves: v })} />
      <NumericField label="Defesas em saídas do gol" value={stats.rushSaves} onChange={(v) => onUpdate({ rushSaves: v })} />
      <SectionTitle>Pênaltis</SectionTitle>
      <NumericField label="Pênaltis defendidos" value={stats.penaltiesSaved} onChange={(v) => onUpdate({ penaltiesSaved: v })} />
      <NumericField label="Gols sofridos de pênalti" value={stats.penaltyGoalsConceded} onChange={(v) => onUpdate({ penaltyGoalsConceded: v })} />
      <NumericField label="Defesas na disputa de pênaltis" value={stats.penaltyShootoutSaves} onChange={(v) => onUpdate({ penaltyShootoutSaves: v })} />
      <NumericField label="Gols sofridos na disputa de pênalti" value={stats.penaltyShootoutGoalsConceded} onChange={(v) => onUpdate({ penaltyShootoutGoalsConceded: v })} />
      <SectionTitle>Outras</SectionTitle>
      <NumericField label="Afastar de soco" value={stats.punchClearances} onChange={(v) => onUpdate({ punchClearances: v })} />
      <NumericField label="Agarrar cruzamento" value={stats.crossesCaught} onChange={(v) => onUpdate({ crossesCaught: v })} />
      <SectionTitle>Tipo de Finalização Defendida</SectionTitle>
      <NumericField label="Normal" value={stats.savedTypeNormal} onChange={(v) => onUpdate({ savedTypeNormal: v })} />
      <NumericField label="Colocada" value={stats.savedTypeColocada} onChange={(v) => onUpdate({ savedTypeColocada: v })} />
      <NumericField label="Cabeçada" value={stats.savedTypeHeader} onChange={(v) => onUpdate({ savedTypeHeader: v })} />
    </div>
  );
}

const OUTFIELD_TABS: { id: DrawerTab; label: string; icon: string }[] = [
  { id: "resumo",       label: "Resumo",        icon: "📋" },
  { id: "posse",        label: "Posse",        icon: "🏃" },
  { id: "finalizacoes", label: "Finalizações",  icon: "⚽" },
  { id: "passes",       label: "Passes",        icon: "🎯" },
  { id: "defesa",       label: "Defesa",        icon: "🛡️" },
];

const GK_TABS: { id: DrawerTab; label: string; icon: string }[] = [
  { id: "gl", label: "Goleiro", icon: "🧤" },
];

export function RegistroCompletoDrawer({ playerName, isGK, stats, onUpdate, onClose, onNextPlayer }: Props) {
  const tabDefs = isGK ? GK_TABS : OUTFIELD_TABS;
  const [activeTab, setActiveTab] = useState<DrawerTab>(tabDefs[0].id);
  const [showScanner, setShowScanner] = useState(false);

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[250]"
        style={{ background: "rgba(0,0,0,0.6)" }}
        onClick={onClose}
      />
      <div
        className="fixed inset-x-0 bottom-0 z-[260] rounded-t-2xl flex flex-col"
        style={{
          background: "#0f0a1e",
          border: "1px solid rgba(255,255,255,0.1)",
          maxHeight: "88vh",
        }}
      >
        {/* Handle + Header */}
        <div className="flex-shrink-0 pt-3 pb-2 px-4">
          <div className="w-10 h-1 rounded-full mx-auto mb-3" style={{ background: "rgba(255,255,255,0.12)" }} />
          <div className="flex items-center justify-between">
            <div>
              <p className="text-white font-bold text-sm">Registro Completo</p>
              <p className="text-white/40 text-xs truncate max-w-[180px]">{playerName}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={(e) => { e.stopPropagation(); setShowScanner(true); }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
                style={{
                  background: "rgba(var(--club-primary-rgb),0.12)",
                  color: "var(--club-primary)",
                  border: "1px solid rgba(var(--club-primary-rgb),0.2)",
                }}
              >
                📷 Escanear
              </button>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-white/35 hover:text-white transition-colors text-xl leading-none"
              >
                ×
              </button>
            </div>
          </div>
        </div>

        {/* Tab strip */}
        <div className="flex-shrink-0 flex gap-1 px-4 pb-2 overflow-x-auto">
          {tabDefs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold flex-shrink-0 transition-all"
                style={{
                  background: active ? "rgba(var(--club-primary-rgb),0.15)" : "rgba(255,255,255,0.05)",
                  color: active ? "var(--club-primary)" : "rgba(255,255,255,0.4)",
                  border: active ? "1px solid rgba(var(--club-primary-rgb),0.25)" : "1px solid rgba(255,255,255,0.07)",
                }}
              >
                <span>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }} />

        {/* Tab content */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {activeTab === "resumo"       && <ResumoTab       stats={stats} onUpdate={onUpdate} />}
          {activeTab === "posse"        && <PosseTab        stats={stats} onUpdate={onUpdate} />}
          {activeTab === "finalizacoes" && <FinalizacoesTab stats={stats} onUpdate={onUpdate} />}
          {activeTab === "passes"       && <PassesTab       stats={stats} onUpdate={onUpdate} />}
          {activeTab === "defesa"       && <DefesaTab       stats={stats} onUpdate={onUpdate} />}
          {activeTab === "gl"           && <GLTab           stats={stats} onUpdate={onUpdate} />}
        </div>

        {/* Footer */}
        <div className="flex-shrink-0 px-4 py-3" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          <div className="flex gap-2">
            {onNextPlayer && (
              <button
                onClick={() => { onClose(); onNextPlayer(); }}
                className="flex-1 py-2.5 rounded-xl text-xs font-semibold transition-all"
                style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.5)" }}
              >
                Próximo jogador →
              </button>
            )}
            <button
              onClick={onClose}
              className="flex-[2] py-2.5 rounded-xl font-bold text-sm"
              style={{ background: "var(--club-primary)", color: "#fff" }}
            >
              Confirmar
            </button>
          </div>
        </div>
      </div>

      {showScanner && (
        <StatScanner
          isGK={isGK}
          playerName={playerName}
          currentStats={stats}
          onPartialSave={(patch) => onUpdate(patch)}
          onConfirm={(patch) => {
            onUpdate(patch);
            setShowScanner(false);
          }}
          onClose={() => setShowScanner(false)}
          onNextPlayer={onNextPlayer}
        />
      )}
    </>,
    document.body,
  );
}
