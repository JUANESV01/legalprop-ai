import React, { useEffect, useState } from 'react';
import {
  Check,
  Crown,
  ExternalLink,
  Loader2,
  Receipt,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { apiService } from '../../services/api';
import { PaymentRecord, PlanStatusResponse, UserProfile } from '../../types';

interface PricingModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile | null;
  planStatus: PlanStatusResponse | null;
  reasonNotice?: string | null;
  onOpenAuth: (tab: 'login' | 'register') => void;
}

export const PricingModal: React.FC<PricingModalProps> = ({
  isOpen,
  onClose,
  user,
  planStatus,
  reasonNotice,
  onOpenAuth,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [showPayments, setShowPayments] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setAcceptedTerms(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const priceCop = planStatus?.pro_plan?.price_cop || 55900;
  const formattedPrice = `$${priceCop.toLocaleString('es-CO')} COP`;
  const isPro = Boolean(planStatus?.is_pro);

  const handleCheckout = async () => {
    if (!user) {
      onClose();
      onOpenAuth('register');
      return;
    }
    if (!acceptedTerms) {
      setError('Debes aceptar las condiciones del pago y activación inmediata (Ley 1480 de 2011) antes de continuar a Wompi.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const redirectUrl = `${window.location.origin}/chat/new`;
      const session = await apiService.createWompiCheckout(redirectUrl);
      window.location.href = session.checkout_url;
    } catch (e: any) {
      setError(e?.message || 'No se pudo abrir la pasarela de pagos Wompi.');
      setBusy(false);
    }
  };

  const handleLoadPayments = async () => {
    const next = !showPayments;
    setShowPayments(next);
    if (next && user && payments.length === 0) {
      try {
        setPayments(await apiService.listPayments());
      } catch {
        /* silencioso */
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pricing-modal-title"
    >
      <div className="w-full max-w-3xl bg-cream-50 border border-cream-200 rounded-2xl shadow-elevated overflow-hidden max-h-[92vh] flex flex-col">
        {/* Cabecera */}
        <div className="px-6 py-4 bg-white border-b border-cream-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700">
              <Crown className="w-4 h-4" />
            </div>
            <div>
              <h2 id="pricing-modal-title" className="text-base font-bold text-slate-900">
                Planes y Límites — LegalProp AI
              </h2>
              <p className="text-xs text-slate-600">
                Un solo plan completo con pago seguro en Colombia vía Wompi (PSE, Nequi, Bancolombia y tarjetas)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar planes"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-cream-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {reasonNotice && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs font-medium leading-relaxed">
              {reasonNotice}
            </div>
          )}

          {/* Resumen de consumo actual */}
          {planStatus && (
            <div className="p-3.5 rounded-xl bg-white border border-cream-200 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">Tu estado actual: {planStatus.label}</span>
                  {isPro && (
                    <span className="px-2 py-0.5 rounded-full bg-teal-700 text-white text-[10px] font-bold">
                      ACTIVO
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600">
                  {isPro
                    ? planStatus.days_remaining != null
                      ? `Te quedan ${planStatus.days_remaining} día(s) de acceso Pro completo.`
                      : 'Acceso Pro completo activo.'
                    : `Hoy: ${planStatus.queries_today}/${planStatus.queries_limit ?? '∞'} consultas • Documentos: ${planStatus.documents_count}/${planStatus.documents_limit ?? 0}${
                        planStatus.tier === 'free'
                          ? ` • Nemotron: ${planStatus.nemotron_today}/${planStatus.nemotron_limit}`
                          : ''
                      }`}
                </p>
              </div>
              {user && (
                <button
                  type="button"
                  onClick={handleLoadPayments}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-cream-300 text-slate-700 hover:bg-cream-100 text-[11px] font-semibold"
                >
                  <Receipt className="w-3.5 h-3.5 text-teal-700" />
                  <span>{showPayments ? 'Ocultar pagos' : 'Mis pagos'}</span>
                </button>
              )}
            </div>
          )}

          {showPayments && (
            <div className="bg-white border border-cream-200 rounded-xl p-3 space-y-2 text-xs">
              <div className="font-bold text-slate-800 text-[11px] uppercase tracking-wider">
                Historial de pagos Wompi
              </div>
              {payments.length === 0 ? (
                <p className="text-slate-500 text-[11px]">Aún no tienes transacciones registradas.</p>
              ) : (
                <div className="divide-y divide-cream-200">
                  {payments.map((p) => (
                    <div key={p.id} className="py-2 flex items-center justify-between gap-2 text-[11px]">
                      <div>
                        <span className="font-mono font-semibold text-slate-900">{p.reference}</span>
                        <span className="text-slate-500 ml-2">
                          ${p.amount_cop.toLocaleString('es-CO')} {p.currency}
                          {p.payment_method_type ? ` • ${p.payment_method_type}` : ''}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          p.status === 'APPROVED'
                            ? 'bg-emerald-50 text-emerald-800'
                            : p.status === 'PENDING'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-rose-50 text-rose-800'
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Comparativa de planes */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Invitado */}
            <div className="p-4 rounded-2xl bg-white border border-cream-200 flex flex-col justify-between space-y-4">
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Invitado</div>
                <div className="text-xl font-bold text-slate-900">$0</div>
                <ul className="space-y-2 text-xs text-slate-700 pt-1">
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-teal-700 mt-0.5 shrink-0" />
                    <span>5 consultas jurídicas por día</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-teal-700 mt-0.5 shrink-0" />
                    <span>Motor Auto / Google Gemini</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-teal-700 mt-0.5 shrink-0" />
                    <span>Calculadora IPC Ley 820</span>
                  </li>
                  <li className="flex items-start gap-2 text-slate-400">
                    <X className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                    <span>Sin subida de archivos ni borradores .docx</span>
                  </li>
                </ul>
              </div>
              <div className="text-[11px] text-slate-500 font-medium">
                {planStatus?.tier === 'guest' ? 'Plan actual' : 'Sin registro'}
              </div>
            </div>

            {/* Gratis */}
            <div className="p-4 rounded-2xl bg-white border border-cream-300 flex flex-col justify-between space-y-4">
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-teal-800 uppercase tracking-wider">Cuenta Gratis</div>
                <div className="text-xl font-bold text-slate-900">$0 <span className="text-xs font-normal text-slate-500">/ siempre</span></div>
                <ul className="space-y-2 text-xs text-slate-700 pt-1">
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-teal-700 mt-0.5 shrink-0" />
                    <span><strong>15 consultas</strong> jurídicas por día</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-teal-700 mt-0.5 shrink-0" />
                    <span>Hasta <strong>4 documentos privados</strong> (PDF, Word, Excel, OCR)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-teal-700 mt-0.5 shrink-0" />
                    <span>Google Gemini + <strong>2 pruebas/día de NVIDIA Nemotron</strong></span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-teal-700 mt-0.5 shrink-0" />
                    <span>Historial persistente y Habeas Data (Ley 1581)</span>
                  </li>
                </ul>
              </div>
              {!user ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuth('register');
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-cream-100 hover:bg-cream-200 border border-cream-300 text-slate-900 text-xs font-bold transition-colors"
                >
                  Crear cuenta gratis
                </button>
              ) : (
                <div className="text-[11px] text-slate-600 font-semibold">
                  {planStatus?.tier === 'free' ? 'Tu plan actual' : 'Incluido en Pro'}
                </div>
              )}
            </div>

            {/* LegalProp Pro */}
            <div className="p-4 rounded-2xl bg-teal-950 text-white border-2 border-teal-600 shadow-card flex flex-col justify-between space-y-4 relative">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-teal-200 uppercase tracking-wider">
                    <Sparkles className="w-3.5 h-3.5" />
                    LegalProp Pro
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-teal-700 text-[10px] font-bold">
                    Plan único
                  </span>
                </div>
                <div>
                  <span className="text-2xl font-extrabold">{formattedPrice}</span>
                  <span className="text-xs text-teal-200"> / 30 días</span>
                </div>
                <ul className="space-y-2 text-xs text-teal-50 pt-1">
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-300 mt-0.5 shrink-0" />
                    <span><strong>Consultas ilimitadas</strong> todos los días</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-300 mt-0.5 shrink-0" />
                    <span>Hasta <strong>50 documentos privados</strong> (PDF, DOCX, XLSX, OCR)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-300 mt-0.5 shrink-0" />
                    <span><strong>Borradores descargables</strong> ilimitados (.docx, .pdf, .txt)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-300 mt-0.5 shrink-0" />
                    <span><strong>Multi-IA completa sin límites:</strong> Gemini + Grok AI + NVIDIA Nemotron</span>
                  </li>
                </ul>
              </div>

              <div className="space-y-2.5">
                {user && (
                  <label className="flex items-start gap-2 text-[10.5px] text-teal-100 leading-snug cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={acceptedTerms}
                      onChange={(e) => {
                        setAcceptedTerms(e.target.checked);
                        if (e.target.checked) setError(null);
                      }}
                      className="mt-0.5 rounded border-teal-400 text-teal-600 focus:ring-white shrink-0"
                    />
                    <span>
                      Acepto los{' '}
                      <a
                        href="/privacidad#pagos-wompi"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline font-semibold text-white hover:text-teal-200"
                      >
                        Términos de Pago y Retracto
                      </a>{' '}
                      (pago único por 30 días sin cobro automático y activación inmediata del servicio digital).
                    </span>
                  </label>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCheckout}
                  className="w-full py-2.5 px-3 rounded-xl bg-white hover:bg-cream-100 text-teal-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
                >
                  {busy ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Abriendo Wompi...</span>
                    </>
                  ) : (
                    <>
                      <span>{isPro ? 'Renovar +30 días con Wompi' : user ? 'Pagar con Wompi' : 'Registrarse y activar Pro'}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
                <div className="flex items-center justify-center gap-1.5 text-[10px] text-teal-200">
                  <ShieldCheck className="w-3 h-3" />
                  <span>PSE • Nequi • Daviplata • Bancolombia • Tarjetas</span>
                </div>
              </div>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-medium">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
