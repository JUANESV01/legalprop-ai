import React from 'react';
import {
  PanelLeft,
  PanelLeftClose,
  FileUp,
  Calculator,
  Plus,
  Crown,
  Smartphone,
} from 'lucide-react';
import { Logo } from './Logo';
import { BackendHealthResponse, PlanStatusResponse } from '../types';

interface HeaderProps {
  health: BackendHealthResponse | null;
  sidebarOpen: boolean;
  userDocsCount: number;
  conversationTitle?: string;
  planStatus?: PlanStatusResponse | null;
  hasMessages?: boolean;
  onToggleSidebar: () => void;
  onGoHome: () => void;
  onNewConversation?: () => void;
  onOpenDocuments: () => void;
  onOpenIpc: () => void;
  onOpenPricing?: () => void;
  onOpenMobileApp?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  health,
  sidebarOpen,
  userDocsCount,
  conversationTitle,
  planStatus,
  hasMessages,
  onToggleSidebar,
  onGoHome,
  onNewConversation,
  onOpenDocuments,
  onOpenIpc,
  onOpenPricing,
  onOpenMobileApp,
}) => {
  const isHealthy = health?.status === 'healthy';
  const remainingQueries =
    planStatus && planStatus.queries_limit !== null
      ? Math.max(0, planStatus.queries_limit - planStatus.queries_today)
      : null;

  return (
    <header className="pt-safe border-b border-cream-200/90 bg-cream-50/95 backdrop-blur-sm sticky top-0 z-30 shrink-0">
      <div className="h-14 px-3 sm:px-5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* En tabletas, PC y Mac se mantiene exactamente el botón de panel lateral */}
          <button
            type="button"
            onClick={onToggleSidebar}
            className="hidden md:inline-flex p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-cream-200/60 transition-colors"
            title={sidebarOpen ? 'Ocultar panel lateral' : 'Mostrar panel lateral'}
            aria-label={sidebarOpen ? 'Ocultar panel lateral' : 'Mostrar panel lateral'}
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-4 h-4" />
            ) : (
              <PanelLeft className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onGoHome}
            className="text-left focus:outline-none shrink-0"
            title="Ir a la página principal"
          >
            <Logo size="sm" showText={true} />
          </button>

          {conversationTitle && (
            <>
              <span className="hidden md:inline text-cream-400 text-sm">/</span>
              <span className="hidden md:inline text-xs font-medium text-slate-600 truncate max-w-xs">
                {conversationTitle}
              </span>
            </>
          )}
        </div>

        {/* Acciones en Tablet / PC / Mac (intactas) */}
        <div className="hidden md:flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 mr-1"
            title={isHealthy ? 'Servicio conectado' : 'Conectando...'}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${isHealthy ? 'bg-teal-600' : 'bg-amber-500'}`}
            />
            <span>{isHealthy ? 'En línea' : 'Conectando'}</span>
          </span>

          <button
            type="button"
            onClick={onOpenIpc}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-cream-100 border border-cream-300/90 transition-colors"
            title="Calculadora de incremento legal de arriendo (IPC)"
          >
            <Calculator className="w-3.5 h-3.5 text-teal-700" />
            <span>IPC</span>
          </button>

          <button
            type="button"
            onClick={onOpenDocuments}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 transition-colors"
            title="Subir o gestionar documentos (PDF, DOCX, TXT)"
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>Documentos</span>
            {userDocsCount > 0 && (
              <span className="text-[10px] font-mono bg-white/20 px-1.5 rounded-full">
                {userDocsCount}
              </span>
            )}
          </button>
        </div>

        {/* Acciones compactas estilo app móvil en teléfonos (< 768px) */}
        <div className="flex md:hidden items-center gap-1.5">
          {planStatus && onOpenPricing && (
            <button
              type="button"
              onClick={onOpenPricing}
              aria-label="Ver plan y consultas disponibles"
              className={`inline-flex items-center gap-1 px-2.5 h-9 rounded-xl border text-[11px] font-bold transition-colors ${
                planStatus.is_pro
                  ? 'bg-teal-700 border-teal-800 text-white'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <Crown
                className={`w-3.5 h-3.5 ${planStatus.is_pro ? 'text-amber-200' : 'text-amber-700'}`}
              />
              <span>
                {planStatus.is_pro ? 'PRO' : `${remainingQueries}/${planStatus.queries_limit}`}
              </span>
            </button>
          )}

          {onOpenMobileApp && (
            <button
              type="button"
              onClick={onOpenMobileApp}
              aria-label="Descargar app Android o instalar en iPhone"
              title="App Android (.APK) / iPhone"
              className="w-9 h-9 rounded-xl bg-white border border-cream-300 text-teal-800 inline-flex items-center justify-center"
            >
              <Smartphone className="w-4 h-4" />
            </button>
          )}

          {hasMessages && onNewConversation && (
            <button
              type="button"
              onClick={onNewConversation}
              aria-label="Nueva consulta"
              title="Nueva consulta"
              className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 inline-flex items-center justify-center"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
