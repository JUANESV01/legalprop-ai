// LegalProp AI — Componente raíz de la Vista (Patrón MVC)
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { ChatContainer } from './features/chat/ChatContainer';
import { ChatInput } from './features/chat/ChatInput';
import { DocumentUploader } from './features/documents/DocumentUploader';
import { DocumentList } from './features/documents/DocumentList';
import { LegalDisclaimer } from './components/LegalDisclaimer';
import { AboutModal } from './components/AboutModal';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobileAppModal } from './components/MobileAppModal';
import { AccountProfileModal, AuthTab } from './features/auth/AuthModal';
import { IpcCalculatorModal } from './features/tools/IpcCalculatorModal';
import { MasterPanelModal } from './features/admin/MasterPanelModal';
import { PricingModal } from './features/billing/PricingModal';
import { HomePage } from './pages/HomePage';
import { OnboardingPage } from './pages/OnboardingPage';
import { WelcomeOnboardingPage } from './pages/WelcomeOnboardingPage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';
import { useAppRoute } from './hooks/useAppRoute';
import {
  AIProvider,
  ChatMessage,
  BackendHealthResponse,
  UserProfile,
  ConversationSummary,
  DocumentSummary,
  DocumentUploadResponse,
  PlanStatusResponse,
} from './types';
import { apiService, getStoredToken, setOnUnauthorized } from './services/api';
import { AlertCircle, X, Layers } from 'lucide-react';

export const App: React.FC = () => {
  const { route, navigate } = useAppRoute();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<
    'arriendo' | 'propiedad_horizontal' | 'manual_interno' | null
  >(null);
  const [health, setHealth] = useState<BackendHealthResponse | null>(null);

  // Panel lateral desplegable
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  // Modales dentro del chat
  const [isDocModalOpen, setIsDocModalOpen] = useState(false);
  const [docModalDefaultPublic, setDocModalDefaultPublic] = useState(false);
  const [isAboutModalOpen, setIsAboutModalOpen] = useState(false);
  const [isMobileAppModalOpen, setIsMobileAppModalOpen] = useState(false);
  const [isIpcModalOpen, setIsIpcModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isMasterPanelOpen, setIsMasterPanelOpen] = useState(false);
  const [isPricingModalOpen, setIsPricingModalOpen] = useState(false);
  const [pricingReason, setPricingReason] = useState<string | null>(null);
  const [planStatus, setPlanStatus] = useState<PlanStatusResponse | null>(null);

  // Estado de cuenta, historial y documentos
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [conversationTitle, setConversationTitle] = useState<string | undefined>(undefined);
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [isCheckingConversation, setIsCheckingConversation] = useState(false);
  const [appBanner, setAppBanner] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  const [aiProvider, setAiProvider] = useState<AIProvider>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('legalprop_ai_provider') : null;
    return saved === 'gemini' || saved === 'grok' || saved === 'nemotron' || saved === 'auto' ? saved : 'auto';
  });

  const handleChangeAiProvider = (provider: AIProvider) => {
    setAiProvider(provider);
    if (typeof window !== 'undefined') {
      localStorage.setItem('legalprop_ai_provider', provider);
    }
  };

  // Evita recargar la conversación que acabamos de crear por streaming
  const skipNextRouteLoadRef = useRef<string | null>(null);
  const consumedQueryRef = useRef<string | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const sendMessageRef = useRef<(query: string, useWebFallback: boolean) => void>(() => {});

  const abortActiveStream = useCallback(() => {
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
  }, []);

  const fetchHealth = useCallback(async () => {
    try {
      setHealth(await apiService.checkHealth());
    } catch {
      /* backend iniciando */
    }
  }, []);

  const fetchPlanStatus = useCallback(async () => {
    try {
      setPlanStatus(await apiService.getPlanStatus());
    } catch {
      /* silencioso */
    }
  }, []);

  const fetchDocuments = useCallback(async () => {
    try {
      const data = await apiService.listDocuments();
      setDocuments(data.documents || []);
    } catch (err: any) {
      setAppBanner({
        type: 'error',
        text: err?.message || 'No se pudo cargar la lista de documentos.',
      });
    }
  }, []);

  const fetchConversations = useCallback(async () => {
    try {
      setConversations((await apiService.listConversations()) || []);
    } catch (err: any) {
      setAppBanner({
        type: 'error',
        text: err?.message || 'No se pudo cargar tu historial de conversaciones.',
      });
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!getStoredToken()) {
      setUser(null);
      setAuthReady(true);
      return;
    }
    try {
      setUser(await apiService.getMe());
    } catch {
      apiService.logout();
      setUser(null);
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    setOnUnauthorized(() => {
      abortActiveStream();
      setUser(null);
      setAppBanner({
        type: 'info',
        text: 'Tu sesión expiró o fue cerrada por seguridad. Inicia sesión nuevamente si deseas acceder a tus archivos privados.',
      });
    });
    return () => setOnUnauthorized(null);
  }, [abortActiveStream]);

  useEffect(() => {
    return () => abortActiveStream();
  }, [abortActiveStream]);

  useEffect(() => {
    fetchHealth();
    refreshProfile();
    fetchDocuments();
    fetchConversations();
    fetchPlanStatus();
    const interval = setInterval(fetchHealth, 25000);
    return () => clearInterval(interval);
  }, [fetchHealth, refreshProfile, fetchDocuments, fetchConversations, fetchPlanStatus]);

  // Verificar retorno automático desde Wompi Checkout (?id=<wompi_tx_id>)
  useEffect(() => {
    if (!authReady || !user || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const wompiTxId = params.get('id');
    if (!wompiTxId) return;

    (async () => {
      try {
        const res = await apiService.verifyWompiTransaction(wompiTxId);
        setPlanStatus(res.plan);
        await refreshProfile();
        if (res.activated_pro) {
          setAppBanner({
            type: 'info',
            text: `¡Pago aprobado (${res.payment_method_type || 'Wompi'})! Tu plan LegalProp Pro quedó activo por 30 días.`,
          });
        } else {
          setAppBanner({
            type: 'info',
            text: `Estado de tu transacción Wompi (${res.reference}): ${res.status}.`,
          });
        }
      } catch (e: any) {
        setAppBanner({
          type: 'error',
          text: e?.message || 'No se pudo verificar el estado de tu pago en Wompi.',
        });
      } finally {
        params.delete('id');
        params.delete('env');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}`;
        window.history.replaceState(null, '', nextUrl);
      }
    })();
  }, [authReady, user, refreshProfile]);

  // Actualizar título de la pestaña según la ruta y conversación activa
  useEffect(() => {
    if (route.page === 'home') {
      document.title = 'LegalProp AI — Asistente Legal de Propiedad Horizontal, Arriendos y Contratos';
    } else if (route.page === 'login') {
      document.title = 'Iniciar sesión — LegalProp AI';
    } else if (route.page === 'onboarding') {
      document.title = 'Bienvenida — LegalProp AI';
    } else if (route.page === 'privacy') {
      document.title = 'Política de Tratamiento de Datos — LegalProp AI';
    } else if (conversationTitle) {
      document.title = `${conversationTitle} — LegalProp AI`;
    } else {
      document.title = 'Nueva consulta — LegalProp AI';
    }
  }, [route.page, conversationTitle]);

  // Si ya está autenticado y entra a /login, redirigir a /chat/new
  useEffect(() => {
    if (authReady && user && route.page === 'login') {
      navigate('/chat/new', { replace: true });
    }
  }, [authReady, user, route.page, navigate]);

  const loadConversationById = useCallback(
    async (id: string) => {
      setIsCheckingConversation(true);
      try {
        const detail = await apiService.getConversation(id);
        setConversationId(detail.id);
        setConversationTitle(detail.title);
        setMessages(
          detail.messages.map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            citations: m.citations,
            disambiguation: m.metadata?.disambiguation || null,
            metadata: m.metadata,
            timestamp: new Date(m.created_at).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          }))
        );
      } catch {
        // Si la conversación no existe, está incompleta o no pertenece a la sesión actual, redirigir a '/'
        setConversationId(undefined);
        setConversationTitle(undefined);
        setMessages([]);
        navigate('/', { replace: true });
      } finally {
        setIsCheckingConversation(false);
      }
    },
    [navigate]
  );

  // Sincronizar URL (/chat/new y /chat/:id) con el estado del chat
  useEffect(() => {
    if (route.page !== 'chat') {
      consumedQueryRef.current = null;
      return;
    }
    if (!authReady) return;

    if (route.openDocs) {
      setDocModalDefaultPublic(false);
      setIsDocModalOpen(true);
      window.history.replaceState(null, '', '/chat/new');
    }

    if (route.openIpc) {
      setIsIpcModalOpen(true);
      window.history.replaceState(null, '', '/chat/new');
    }

    if (route.conversationId === null) {
      if (route.initialQuery && consumedQueryRef.current !== route.initialQuery) {
        const pendingQ = route.initialQuery;
        consumedQueryRef.current = pendingQ;
        setConversationId(undefined);
        setConversationTitle(undefined);
        setMessages([]);
        window.history.replaceState(null, '', '/chat/new');
        sendMessageRef.current(pendingQ, false);
        return;
      }

      if (conversationId !== undefined) {
        setConversationId(undefined);
        setConversationTitle(undefined);
        setMessages([]);
      }
      return;
    }

    if (skipNextRouteLoadRef.current === route.conversationId) {
      skipNextRouteLoadRef.current = null;
      return;
    }

    if (route.conversationId !== conversationId) {
      loadConversationById(route.conversationId);
    }
  }, [authReady, route, conversationId, loadConversationById]);

  const handleAuthSuccess = async (loggedUser: UserProfile) => {
    abortActiveStream();
    setUser(loggedUser);
    setAppBanner(null);
    try {
      const mig = await apiService.migrateGuestSession();
      if ((mig.migrated_conversations || 0) > 0 || (mig.migrated_documents || 0) > 0) {
        setAppBanner({
          type: 'info',
          text: `Se conservaron en tu cuenta ${mig.migrated_conversations} chat(s) y ${mig.migrated_documents} documento(s) de tu sesión temporal.`,
        });
      }
    } catch {
      /* si no había datos temporales de invitado */
    }
    setMessages([]);
    setConversationId(undefined);
    setConversationTitle(undefined);
    setSelectedDocIds([]);
    fetchDocuments();
    fetchConversations();
    refreshProfile();
    fetchPlanStatus();
  };

  const handleLogout = () => {
    abortActiveStream();
    apiService.logout();
    setUser(null);
    setMessages([]);
    setConversationId(undefined);
    setConversationTitle(undefined);
    setSelectedDocIds([]);
    setAppBanner(null);
    fetchDocuments();
    fetchConversations();
    fetchPlanStatus();
    navigate('/chat/new', { replace: true });
  };

  const handleNewConversation = () => {
    abortActiveStream();
    setIsLoading(false);
    setMessages([]);
    setConversationId(undefined);
    setConversationTitle(undefined);
    navigate('/chat/new');
  };

  const handleSelectConversation = (id: string) => {
    if (id !== conversationId) {
      abortActiveStream();
      setIsLoading(false);
    }
    navigate(`/chat/${encodeURIComponent(id)}`);
  };

  const handleOpenAuthRoute = (tab: AuthTab) => {
    const query = tab === 'login' ? '' : `?tab=${tab}`;
    navigate(`/login${query}`);
  };

  const handleRenameConversation = async (id: string, title: string) => {
    await apiService.renameConversation(id, title);
    if (id === conversationId) setConversationTitle(title);
    fetchConversations();
  };

  const handleDeleteConversation = async (id: string) => {
    await apiService.deleteConversation(id);
    if (id === conversationId) handleNewConversation();
    fetchConversations();
    refreshProfile();
  };

  const handleToggleDocId = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleUploadSuccess = (uploaded?: DocumentUploadResponse) => {
    fetchHealth();
    fetchDocuments();
    refreshProfile();
    if (uploaded?.document_id) {
      setSelectedDocIds((prev) =>
        prev.includes(uploaded.document_id) ? prev : [...prev, uploaded.document_id]
      );
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    await apiService.deleteDocument(docId);
    setSelectedDocIds((prev) => prev.filter((id) => id !== docId));
    fetchHealth();
    fetchDocuments();
    refreshProfile();
  };

  const handleTogglePublicMaster = async (doc: DocumentSummary) => {
    await apiService.updateDocumentMaster(doc.id, { is_public: !doc.is_public });
    fetchHealth();
    fetchDocuments();
  };

  const handleExportMessagePdf = async (question: string, message: ChatMessage) => {
    await apiService.downloadMessagePdf({
      message_id: message.id,
      question,
      answer: message.content,
      citations: message.citations || [],
      category: selectedCategory || 'General',
      user_name: user?.full_name || null,
      conversation_title: conversationTitle || null,
    });
  };

  const handleOpenPricing = (reason?: string) => {
    setPricingReason(reason || null);
    setIsPricingModalOpen(true);
    fetchPlanStatus();
  };

  const handleExportDraft = async (
    title: string,
    content: string,
    format: 'docx' | 'pdf' | 'txt'
  ) => {
    try {
      await apiService.downloadDraftDocument({
        title,
        content,
        format,
        user_name: user?.full_name || null,
      });
    } catch (err: any) {
      const msg = err?.message || 'No se pudo descargar el borrador.';
      if (/LegalProp Pro|Plan Gratis|55\.900/i.test(msg)) {
        handleOpenPricing(msg);
      } else {
        setAppBanner({ type: 'error', text: msg });
      }
    }
  };

  const handleSendMessage = async (query: string, useWebFallback: boolean) => {
    abortActiveStream();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: query,
      timestamp: nowTime,
    };

    const assistantTempId = `a_${Date.now() + 1}`;
    const placeholderAssistant: ChatMessage = {
      id: assistantTempId,
      role: 'assistant',
      content: '',
      citations: [],
      timestamp: nowTime,
      isStreaming: true,
    };

    setMessages((prev) => [...prev, userMsg, placeholderAssistant]);
    setIsLoading(true);
    setAppBanner(null);

    const syncConversationUrl = (newId?: string) => {
      if (!newId) return;
      if (newId !== conversationId) {
        skipNextRouteLoadRef.current = newId;
        setConversationId(newId);
        navigate(`/chat/${encodeURIComponent(newId)}`, { replace: true });
      }
    };

    try {
      await apiService.streamChat(
        {
          query,
          category: selectedCategory,
          conversation_id: conversationId,
          document_ids: selectedDocIds.length > 0 ? selectedDocIds : undefined,
          use_web_fallback: useWebFallback,
          ai_provider: aiProvider,
        },
        {
          onMetadata: (meta) => {
            if (controller.signal.aborted) return;
            syncConversationUrl(meta.conversation_id);
            if (meta.conversation_title) setConversationTitle(meta.conversation_title);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantTempId
                  ? {
                      ...m,
                      citations: meta.citations || [],
                      disambiguation: meta.disambiguation || null,
                      metadata: {
                        ...(m.metadata || {}),
                        user_documents_used: meta.user_documents_used,
                        web_fallback_used: meta.web_fallback_used,
                        is_draft_document: meta.is_draft_document,
                      },
                    }
                  : m
              )
            );
          },
          onProvider: (prov) => {
            if (controller.signal.aborted) return;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantTempId
                  ? {
                      ...m,
                      metadata: {
                        ...(m.metadata || {}),
                        provider_used: prov.provider_used,
                        model_used: prov.model_used,
                        fallback_used: prov.fallback_used,
                      },
                    }
                  : m
              )
            );
          },
          onToken: (text) => {
            if (controller.signal.aborted) return;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantTempId ? { ...m, content: m.content + text } : m
              )
            );
          },
          onWebSources: (updatedCitations) => {
            if (controller.signal.aborted) return;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantTempId
                  ? {
                      ...m,
                      citations: updatedCitations,
                      metadata: { ...(m.metadata || {}), web_fallback_used: true },
                    }
                  : m
              )
            );
          },
          onDone: (info) => {
            if (controller.signal.aborted) return;
            syncConversationUrl(info.conversation_id);
            if (info.conversation_title) setConversationTitle(info.conversation_title);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantTempId
                  ? {
                      ...m,
                      id: info.message_id || m.id,
                      isStreaming: false,
                      metadata: {
                        ...(m.metadata || {}),
                        provider_used: info.provider_used || m.metadata?.provider_used,
                        model_used: info.model_used || m.metadata?.model_used,
                        fallback_used: info.fallback_used ?? m.metadata?.fallback_used,
                        ttft_ms: info.ttft_ms,
                        total_ms: info.total_ms,
                      },
                    }
                  : m
              )
            );
          },
          onError: (detail) => {
            if (controller.signal.aborted) return;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantTempId
                  ? {
                      ...m,
                      content: m.content || `No se pudo procesar la consulta: ${detail}`,
                      isStreaming: false,
                    }
                  : m
              )
            );
          },
        },
        controller.signal
      );
      if (!controller.signal.aborted) {
        fetchConversations();
        refreshProfile();
        fetchPlanStatus();
      }
    } catch (err: any) {
      const isAbort = controller.signal.aborted || err?.name === 'AbortError';
      if (isAbort) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantTempId
              ? {
                  ...m,
                  content: m.content
                    ? `${m.content}\n\n*(Respuesta detenida por el usuario)*`
                    : '*(Respuesta detenida por el usuario)*',
                  isStreaming: false,
                }
              : m
          )
        );
      } else {
        const errMsg = err?.message || 'verifica el servidor';
        if (/Alcanzaste|LegalProp Pro|límite|Nemotron|Grok/i.test(errMsg)) {
          handleOpenPricing(errMsg);
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantTempId
              ? {
                  ...m,
                  content: errMsg,
                  isStreaming: false,
                }
              : m
          )
        );
      }
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
        setIsLoading(false);
      }
    }
  };

  sendMessageRef.current = handleSendMessage;

  // --- RUTA 1: / (Landing page principal) ---
  if (route.page === 'home') {
    return (
      <>
        <HomePage
          user={user}
          onNavigate={(path) => navigate(path)}
          onOpenMobileApp={() => setIsMobileAppModalOpen(true)}
        />
        <MobileAppModal
          isOpen={isMobileAppModalOpen}
          onClose={() => setIsMobileAppModalOpen(false)}
        />
      </>
    );
  }

  // --- RUTA 2: /login (Inicio de sesión, Registro y Recuperación) ---
  if (route.page === 'login') {
    return (
      <OnboardingPage
        initialTab={route.tab}
        onAuthSuccess={handleAuthSuccess}
        onNavigate={(path) => navigate(path)}
      />
    );
  }

  // --- RUTA 3: /onboarding (Pasos rápidos de bienvenida para usuarios nuevos) ---
  if (route.page === 'onboarding') {
    return (
      <WelcomeOnboardingPage
        user={user}
        onSelectCategory={setSelectedCategory}
        onUploadSuccess={handleUploadSuccess}
        onNavigate={(path) => navigate(path)}
      />
    );
  }

  // --- RUTA 4: /privacidad (Política de Tratamiento de Datos Personales — Ley 1581 de 2012) ---
  if (route.page === 'privacy') {
    return <PrivacyPolicyPage onNavigate={(path) => navigate(path)} />;
  }

  // Mientras valida un ID directo de conversación en URL, evitar parpadeo antes de redirigir a '/' si no existe
  if (route.conversationId && (!authReady || isCheckingConversation) && conversationId !== route.conversationId) {
    return (
      <div className="min-h-screen bg-cream-100 flex items-center justify-center text-slate-600 text-xs font-medium">
        Cargando conversación...
      </div>
    );
  }

  // --- RUTA 3 & 4: /chat/new y /chat/:conversationId ---
  const userDocuments = documents.filter((d) => !d.is_public);

  return (
    <div className="flex flex-col h-[100dvh] bg-cream-100 text-slate-800 font-sans selection:bg-teal-100 selection:text-teal-900 overflow-hidden">
      <a
        href="#main-chat"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:bg-teal-800 focus:text-white focus:rounded-lg focus:text-xs focus:font-semibold"
      >
        Saltar al contenido principal
      </a>
      <Header
        health={health}
        sidebarOpen={sidebarOpen}
        userDocsCount={userDocuments.length}
        conversationTitle={conversationTitle}
        planStatus={planStatus}
        hasMessages={messages.length > 0}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onGoHome={() => navigate('/')}
        onNewConversation={handleNewConversation}
        onOpenDocuments={() => {
          setDocModalDefaultPublic(false);
          setIsDocModalOpen(true);
        }}
        onOpenIpc={() => setIsIpcModalOpen(true)}
        onOpenPricing={() => handleOpenPricing()}
        onOpenMobileApp={() => setIsMobileAppModalOpen(true)}
      />

      <div className="flex flex-1 overflow-hidden relative">
        <Sidebar
          isOpen={sidebarOpen}
          onCloseMobile={() => {
            if (typeof window !== 'undefined' && window.innerWidth < 1024) {
              setSidebarOpen(false);
            }
          }}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          conversations={conversations}
          activeConversationId={conversationId}
          onNewConversation={handleNewConversation}
          onSelectConversation={handleSelectConversation}
          onRenameConversation={handleRenameConversation}
          onDeleteConversation={handleDeleteConversation}
          onExportConversationPdf={(id) => apiService.downloadConversationPdf(id)}
          user={user}
          planStatus={planStatus}
          onOpenAuth={handleOpenAuthRoute}
          onOpenProfile={() => setIsProfileModalOpen(true)}
          onOpenPricing={() => handleOpenPricing()}
          onOpenAbout={() => setIsAboutModalOpen(true)}
          onOpenDocuments={() => {
            setDocModalDefaultPublic(false);
            setIsDocModalOpen(true);
          }}
          onOpenIpc={() => setIsIpcModalOpen(true)}
          onOpenMasterPanel={() => setIsMasterPanelOpen(true)}
          onOpenMobileApp={() => setIsMobileAppModalOpen(true)}
        />

        <main id="main-chat" className="flex-1 flex flex-col min-w-0 bg-cream-100 relative">
          {appBanner && (
            <div
              role="status"
              className={`mx-4 sm:mx-6 mt-2 px-3.5 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                appBanner.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : 'bg-teal-50 border-teal-200 text-teal-950'
              }`}
            >
              <span className="flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{appBanner.text}</span>
              </span>
              <button
                type="button"
                onClick={() => setAppBanner(null)}
                aria-label="Cerrar aviso"
                className="p-0.5 rounded hover:bg-black/5 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <ChatContainer
            messages={messages}
            userName={user?.full_name}
            onSelectPrompt={(p) => handleSendMessage(p, false)}
            onExportPdf={handleExportMessagePdf}
            onExportDraft={handleExportDraft}
          />

          <ChatInput
            onSendMessage={handleSendMessage}
            onStopStreaming={abortActiveStream}
            isLoading={isLoading}
            onOpenUpload={() => {
              setDocModalDefaultPublic(false);
              setIsDocModalOpen(true);
            }}
            userDocuments={userDocuments}
            selectedDocIds={selectedDocIds}
            onToggleDocId={handleToggleDocId}
            aiProvider={aiProvider}
            onChangeAiProvider={handleChangeAiProvider}
            planStatus={planStatus}
            onOpenPricing={handleOpenPricing}
          />
        </main>
      </div>

      <div className="hidden md:block">
        <LegalDisclaimer />
      </div>

      {/* Barra inferior táctil exclusiva para teléfonos (< 768px) */}
      <MobileBottomNav
        historyOpen={sidebarOpen}
        docsOpen={isDocModalOpen}
        ipcOpen={isIpcModalOpen}
        profileOpen={isProfileModalOpen}
        userDocsCount={userDocuments.length}
        selectedDocsCount={selectedDocIds.length}
        hasCategoryFilter={Boolean(selectedCategory)}
        user={user}
        onOpenHistory={() => setSidebarOpen((v) => !v)}
        onGoToChat={() => {
          setSidebarOpen(false);
          setIsDocModalOpen(false);
          setIsIpcModalOpen(false);
          setIsProfileModalOpen(false);
        }}
        onOpenDocuments={() => {
          setSidebarOpen(false);
          setDocModalDefaultPublic(false);
          setIsDocModalOpen(true);
        }}
        onOpenIpc={() => {
          setSidebarOpen(false);
          setIsIpcModalOpen(true);
        }}
        onOpenAccount={() => {
          setSidebarOpen(false);
          if (user) {
            setIsProfileModalOpen(true);
          } else {
            handleOpenAuthRoute('login');
          }
        }}
      />

      {/* Panel lateral de Documentos */}
      {isDocModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex justify-end animate-fadeIn"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl bg-cream-50 border-l border-cream-200 h-full p-5 sm:p-6 overflow-y-auto space-y-5 flex flex-col justify-between shadow-2xl">
            <div className="space-y-5">
              <div className="flex items-center justify-between pb-4 border-b border-cream-200">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700">
                    <Layers className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Documentos y Reglamentos</h2>
                    <p className="text-xs text-slate-500">PDF, Word, TXT, Excel, ODT o imágenes</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDocModalOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-cream-100"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <DocumentUploader
                onUploadSuccess={handleUploadSuccess}
                isMaster={user?.role === 'master'}
                defaultPublic={docModalDefaultPublic}
              />

              <DocumentList
                health={health}
                documents={documents}
                selectedDocIds={selectedDocIds}
                onToggleSelectDoc={handleToggleDocId}
                onDeleteDoc={handleDeleteDocument}
                onTogglePublicMaster={user?.role === 'master' ? handleTogglePublicMaster : undefined}
                isAuthenticated={Boolean(user)}
                isMaster={user?.role === 'master'}
              />
            </div>
          </div>
        </div>
      )}

      <MasterPanelModal
        isOpen={isMasterPanelOpen}
        onClose={() => setIsMasterPanelOpen(false)}
        onOpenGlobalUploader={() => {
          setDocModalDefaultPublic(true);
          setIsDocModalOpen(true);
        }}
        onRefreshDocuments={() => {
          fetchHealth();
          fetchDocuments();
        }}
      />

      <AccountProfileModal
        isOpen={isProfileModalOpen}
        user={user}
        onClose={() => setIsProfileModalOpen(false)}
        onLogout={handleLogout}
        onAccountDeleted={handleLogout}
      />

      <IpcCalculatorModal
        isOpen={isIpcModalOpen}
        onClose={() => setIsIpcModalOpen(false)}
        onAskInChat={(prompt) => handleSendMessage(prompt, true)}
      />

      <PricingModal
        isOpen={isPricingModalOpen}
        onClose={() => {
          setIsPricingModalOpen(false);
          setPricingReason(null);
        }}
        user={user}
        planStatus={planStatus}
        reasonNotice={pricingReason}
        onOpenAuth={(tab) => handleOpenAuthRoute(tab)}
      />

      <AboutModal isOpen={isAboutModalOpen} onClose={() => setIsAboutModalOpen(false)} />
      <MobileAppModal
        isOpen={isMobileAppModalOpen}
        onClose={() => setIsMobileAppModalOpen(false)}
      />
    </div>
  );
};

export default App;
