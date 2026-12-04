import React, { useEffect, useId, useRef } from 'react';
import { Check, Download, Share, Smartphone, Sparkles, X } from 'lucide-react';

interface MobileAppModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const DEFAULT_APK_URL = '/downloads/legalprop_ai_v1.2.5.apk';

export const ANDROID_APK_VERSION = '1.2.5';
export const ANDROID_APK_FILENAME = 'legalprop_ai_v1.2.5.apk';
export const ANDROID_APK_URL: string =
  (import.meta as any).env?.VITE_ANDROID_APK_URL?.trim() || DEFAULT_APK_URL;

function detectPlatform(): 'ios' | 'android' | 'other' {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'other';
}

export const MobileAppModal: React.FC<MobileAppModalProps> = ({ isOpen, onClose }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const platform = detectPlatform();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Fallback de light-dismiss en Safari cuando closedby="any" no está disponible
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      if (isOpen) onClose();
    };
    dialog.addEventListener('close', handleClose);

    if ('closedBy' in HTMLDialogElement.prototype) {
      return () => dialog.removeEventListener('close', handleClose);
    }

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, [isOpen, onClose]);

  const androidCard = (
    <div className="rounded-2xl bg-white border border-cream-200 p-4 sm:p-5 space-y-3 shadow-soft">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700 shrink-0">
            <Smartphone className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">App nativa para Android</h2>
            <p className="text-[11px] text-slate-500">v{ANDROID_APK_VERSION} · 73 MB · Instalador oficial (.APK) gratis</p>
          </div>
        </div>
        {platform === 'android' && (
          <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-teal-100 text-teal-900">
            Tu dispositivo
          </span>
        )}
      </div>

      <ul className="space-y-1.5 text-xs text-slate-700">
        <li className="flex items-start gap-2">
          <Check className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
          <span>Escáner OCR con la cámara, respuestas en vivo y calculadora IPC.</span>
        </li>
        <li className="flex items-start gap-2">
          <Check className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
          <span>Sincroniza tu misma cuenta, historial, archivos y plan Pro con la web.</span>
        </li>
      </ul>

      <a
        href={ANDROID_APK_URL}
        download={ANDROID_APK_FILENAME}
        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold transition-colors"
      >
        <Download className="w-4 h-4" aria-hidden="true" />
        <span>Descargar LegalProp AI v{ANDROID_APK_VERSION} (.APK)</span>
      </a>

      <p className="text-[11px] text-slate-500 leading-relaxed">
        Al abrir el archivo descargado, si Android te pregunta, toca{' '}
        <strong className="text-slate-700">“Permitir desde esta fuente”</strong> para instalarlo en segundos.
      </p>
    </div>
  );

  const iosCard = (
    <div className="rounded-2xl bg-cream-50 border border-cream-200 p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-white border border-cream-300 flex items-center justify-center text-slate-800 shrink-0">
            <Sparkles className="w-5 h-5 text-teal-700" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">iPhone y iPad (iOS)</h2>
            <p className="text-[11px] text-slate-500">App web a pantalla completa · Sin App Store</p>
          </div>
        </div>
        {platform === 'ios' && (
          <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-teal-100 text-teal-900">
            Tu dispositivo
          </span>
        )}
      </div>

      <p className="text-xs text-slate-600 leading-relaxed">
        En iPhone la web ya se adapta automáticamente a modo móvil con barra inferior táctil. Agrégala a tu pantalla de inicio en 10 segundos:
      </p>

      <ol className="space-y-1.5 text-xs text-slate-700">
        <li className="flex items-start gap-2">
          <span className="w-5 h-5 rounded-full bg-teal-700 text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
            1
          </span>
          <span>
            Abre <strong className="text-slate-900">legalprop.site</strong> en <strong className="text-slate-900">Safari</strong>.
          </span>
        </li>
        <li className="flex items-start gap-2">
          <span className="w-5 h-5 rounded-full bg-teal-700 text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
            2
          </span>
          <span className="inline-flex items-center gap-1 flex-wrap">
            Toca el botón <strong className="text-slate-900">Compartir</strong>{' '}
            <Share className="w-3.5 h-3.5 text-teal-700 inline" aria-hidden="true" /> en la barra inferior.
          </span>
        </li>
        <li className="flex items-start gap-2">
          <span className="w-5 h-5 rounded-full bg-teal-700 text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
            3
          </span>
          <span>
            Elige <strong className="text-slate-900">“Agregar a inicio”</strong> y quedará con el ícono oficial de LegalProp AI.
          </span>
        </li>
      </ol>
    </div>
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as any)}
      className="m-auto w-[calc(100%-1.5rem)] max-w-lg rounded-3xl bg-cream-100 border border-cream-200 p-0 text-slate-800 shadow-2xl overflow-hidden"
    >
      <div className="bg-cream-50 px-5 py-4 border-b border-cream-200 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/icon-512.png"
            alt="Ícono de LegalProp AI"
            className="w-10 h-10 rounded-xl shadow-soft shrink-0"
          />
          <div className="min-w-0">
            <h1 id={titleId} className="text-base font-bold text-slate-950 truncate">
              LegalProp AI en tu celular
            </h1>
            <p className="text-xs text-slate-500 truncate">
              Gratis para Android (.APK) y iPhone (Safari)
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar ventana de descarga móvil"
          className="w-9 h-9 rounded-xl bg-cream-100 hover:bg-cream-200 text-slate-600 hover:text-slate-900 inline-flex items-center justify-center shrink-0 transition-colors"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-4 sm:p-5 space-y-3.5 max-h-[78dvh] overflow-y-auto">
        {platform === 'ios' ? (
          <>
            {iosCard}
            {androidCard}
          </>
        ) : (
          <>
            {androidCard}
            {iosCard}
          </>
        )}
      </div>
    </dialog>
  );
};
