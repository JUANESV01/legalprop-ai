import React from 'react';
import { Calculator, Clock, FileText, MessageSquare, User as UserIcon } from 'lucide-react';
import { UserProfile } from '../types';

interface MobileBottomNavProps {
  historyOpen: boolean;
  docsOpen: boolean;
  ipcOpen: boolean;
  profileOpen: boolean;
  userDocsCount: number;
  selectedDocsCount: number;
  hasCategoryFilter: boolean;
  user: UserProfile | null;
  onOpenHistory: () => void;
  onGoToChat: () => void;
  onOpenDocuments: () => void;
  onOpenIpc: () => void;
  onOpenAccount: () => void;
}

/**
 * Barra de navegación inferior exclusiva para teléfonos (< 768px / md:hidden).
 * En tabletas, PC y Mac permanece oculta para mantener intacta la vista de escritorio.
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  historyOpen,
  docsOpen,
  ipcOpen,
  profileOpen,
  userDocsCount,
  selectedDocsCount,
  hasCategoryFilter,
  user,
  onOpenHistory,
  onGoToChat,
  onOpenDocuments,
  onOpenIpc,
  onOpenAccount,
}) => {
  const chatActive = !historyOpen && !docsOpen && !ipcOpen && !profileOpen;

  const items = [
    {
      id: 'history',
      label: 'Historial',
      Icon: Clock,
      active: historyOpen,
      dot: hasCategoryFilter,
      onClick: onOpenHistory,
    },
    {
      id: 'chat',
      label: 'Chat',
      Icon: MessageSquare,
      active: chatActive,
      dot: false,
      onClick: onGoToChat,
    },
    {
      id: 'docs',
      label: userDocsCount > 0 ? `Docs (${userDocsCount})` : 'Docs',
      Icon: FileText,
      active: docsOpen,
      dot: selectedDocsCount > 0,
      onClick: onOpenDocuments,
    },
    {
      id: 'ipc',
      label: 'IPC',
      Icon: Calculator,
      active: ipcOpen,
      dot: false,
      onClick: onOpenIpc,
    },
    {
      id: 'account',
      label: user ? 'Cuenta' : 'Entrar',
      Icon: UserIcon,
      active: profileOpen,
      dot: false,
      onClick: onOpenAccount,
    },
  ];

  return (
    <nav
      aria-label="Navegación móvil"
      className="md:hidden shrink-0 bg-white/95 backdrop-blur-md border-t border-cream-200 px-1 pt-1.5 pb-safe z-30 shadow-[0_-4px_16px_rgba(6,39,37,0.05)]"
    >
      <div className="grid grid-cols-5 items-center">
        {items.map(({ id, label, Icon, active, dot, onClick }) => (
          <button
            key={id}
            type="button"
            onClick={onClick}
            aria-current={active ? 'page' : undefined}
            className="flex flex-col items-center justify-center gap-0.5 min-h-[48px] py-1 rounded-xl focus:outline-none active:scale-95 transition-transform"
          >
            <span
              className={`relative flex items-center justify-center w-11 h-7 rounded-full transition-colors ${
                active ? 'bg-teal-50 text-teal-800' : 'text-slate-500'
              }`}
            >
              <Icon className="w-[19px] h-[19px]" aria-hidden="true" />
              {dot && (
                <span className="absolute top-1 right-2 w-2 h-2 rounded-full bg-teal-700 ring-2 ring-white" />
              )}
            </span>
            <span
              className={`text-[10.5px] leading-tight truncate max-w-full px-0.5 ${
                active ? 'font-bold text-teal-900' : 'font-medium text-slate-500'
              }`}
            >
              {label}
            </span>
          </button>
        ))}
      </div>
    </nav>
  );
};
