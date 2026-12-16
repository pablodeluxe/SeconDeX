import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FolderOpen,
  Monitor,
  Play,
  RefreshCw,
  Usb,
  XCircle,
} from 'lucide-react';
import type {
  CompanionApkAvailability,
  ConnectedDeviceInfo,
  ConnectionMode,
  ConnectionPhase,
  VirtualDisplayProfile,
} from '../types/secondex';

interface ConnectionSettingsContentProps {
  mode: ConnectionMode;
  phase: ConnectionPhase;
  profile: VirtualDisplayProfile;
  profiles: VirtualDisplayProfile[];
  deviceInfo: ConnectedDeviceInfo | null;
  companionAvailability: CompanionApkAvailability;
  onUpdateProfile: (profile: VirtualDisplayProfile) => void;
  onConnectUsb: () => void;
  onStartDemo: () => void;
  onDisconnect: () => void;
  onInstallHostedCompanion: () => void;
  onInstallCompanionFile: (file: File) => void;
  onRecheckCompanion: () => void;
}

export const ConnectionSettingsContent: React.FC<ConnectionSettingsContentProps> = ({
  mode,
  phase,
  profile,
  profiles,
  deviceInfo,
  companionAvailability,
  onUpdateProfile,
  onConnectUsb,
  onStartDemo,
  onDisconnect,
  onInstallHostedCompanion,
  onInstallCompanionFile,
  onRecheckCompanion,
}) => {
  const [customWidth, setCustomWidth] = useState(profile.width);
  const [customHeight, setCustomHeight] = useState(profile.height);
  const [customDpi, setCustomDpi] = useState(profile.dpi);
  const [bitRateMbps, setBitRateMbps] = useState(profile.bitRateMbps);
  const apkInputRef = useRef<HTMLInputElement | null>(null);

  const applyCustomProfile = () => {
    onUpdateProfile({
      id: 'custom',
      label: `${customWidth} × ${customHeight} · Personalizado`,
      width: Math.max(800, Math.min(3840, customWidth)),
      height: Math.max(600, Math.min(2160, customHeight)),
      dpi: Math.max(120, Math.min(480, customDpi)),
      bitRateMbps,
      maxFps: 60,
      vdSystemDecorations: profile.vdSystemDecorations,
      forceFreeform: profile.forceFreeform,
    });
  };

  return (
    <div className="dex-scrollbar flex h-full flex-col gap-5 overflow-y-auto p-5 text-sm">
      <input
        ref={apkInputRef}
        type="file"
        accept=".apk,application/vnd.android.package-archive"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onInstallCompanionFile(file);
        }}
        className="hidden"
      />

      {deviceInfo && mode === 'usb' && (phase === 'streaming' || phase === 'companion_missing') && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-3.5 text-xs space-y-2.5">
          <div className="flex items-center justify-between font-semibold text-emerald-300">
            <span>Dispositivo USB Detectado</span>
            <span className="font-mono">Android {deviceInfo.androidVersion}</span>
          </div>
          <div className="grid grid-cols-2 gap-y-1 text-slate-300">
            <span>Modelo: {deviceInfo.model}</span>
            <span className="text-right">
              Display:{' '}
              {deviceInfo.virtualDisplayId !== null
                ? `#${deviceInfo.virtualDisplayId}`
                : phase === 'companion_missing'
                ? 'En espera'
                : 'Activo'}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-500/20 pt-2.5 text-[11px]">
            <span className="flex items-center gap-1.5 text-slate-200">
              {deviceInfo.companionInstalled ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span>
                    Companion instalado
                    {deviceInfo.companionVersion ? ` (v${deviceInfo.companionVersion})` : ''} ·{' '}
                    {deviceInfo.displayMode === 'companion-hidden'
                      ? 'Display oculto activo'
                      : 'Listo para iniciar'}
                  </span>
                </>
              ) : (
                <>
                  <XCircle className="h-3.5 w-3.5 text-amber-400" />
                  <span>com.secondex.companion no detectado</span>
                </>
              )}
            </span>

            {!deviceInfo.companionInstalled && (
              <div className="flex flex-wrap items-center gap-1.5">
                {companionAvailability.hostedAvailable && (
                  <button
                    type="button"
                    onClick={onInstallHostedCompanion}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-medium text-white hover:bg-emerald-500 whitespace-nowrap"
                  >
                    <Download className="h-3 w-3" />
                    <span>Instalar APK</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => apkInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 font-medium text-slate-100 hover:bg-white/15 whitespace-nowrap"
                >
                  <FolderOpen className="h-3 w-3" />
                  <span>Cargar .apk</span>
                </button>
                <button
                  type="button"
                  onClick={onRecheckCompanion}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 font-medium text-slate-300 hover:bg-white/10 whitespace-nowrap"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Reverificar</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs leading-relaxed text-slate-300">
        Si al conectar tu teléfono Android por USB las aplicaciones abren en pantalla completa en vez de ventanas móviles, activá en{' '}
        <span className="font-medium text-white">Opciones de desarrollador</span> del teléfono:{' '}
        <span className="text-slate-200">
          Habilitar ventanas libres en pantalla secundaria
        </span>{' '}
        y{' '}
        <span className="text-slate-200">Forzar cambio de tamaño de actividades</span>.
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
          <Monitor className="h-3.5 w-3.5 text-blue-400" />
          <span>Perfiles de Pantalla Virtual</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {profiles.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setCustomWidth(p.width);
                setCustomHeight(p.height);
                setCustomDpi(p.dpi);
                setBitRateMbps(p.bitRateMbps);
                onUpdateProfile(p);
              }}
              className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                profile.id === p.id
                  ? 'border-blue-400 bg-blue-500/20 text-white'
                  : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.06]'
              }`}
            >
              <div className="font-mono font-semibold">
                {p.width}×{p.height}
              </div>
              <div className="text-[11px] text-slate-400">{p.dpi} DPI</div>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <label className="space-y-1">
          <span className="text-slate-400">Ancho (px)</span>
          <input
            type="number"
            value={customWidth}
            onChange={(e) => setCustomWidth(Number(e.target.value))}
            className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 font-mono text-slate-100 outline-none focus:border-blue-400"
          />
        </label>
        <label className="space-y-1">
          <span className="text-slate-400">Alto (px)</span>
          <input
            type="number"
            value={customHeight}
            onChange={(e) => setCustomHeight(Number(e.target.value))}
            className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 font-mono text-slate-100 outline-none focus:border-blue-400"
          />
        </label>
        <label className="space-y-1">
          <span className="text-slate-400">Densidad (DPI)</span>
          <input
            type="number"
            value={customDpi}
            onChange={(e) => setCustomDpi(Number(e.target.value))}
            className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 font-mono text-slate-100 outline-none focus:border-blue-400"
          />
        </label>
        <label className="space-y-1">
          <span className="text-slate-400">Bitrate (Mbps)</span>
          <input
            type="number"
            min={2}
            max={24}
            value={bitRateMbps}
            onChange={(e) => setBitRateMbps(Number(e.target.value))}
            className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 font-mono text-slate-100 outline-none focus:border-blue-400"
          />
        </label>
      </div>

      <div className="space-y-2">
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={profile.vdSystemDecorations}
            onChange={(e) =>
              onUpdateProfile({ ...profile, vdSystemDecorations: e.target.checked })
            }
            className="h-4 w-4 rounded border-white/20 bg-white/10 accent-blue-500"
          />
          <span>Mostrar decoraciones de ventana Android</span>
        </label>
        <div className="flex items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={profile.forceFreeform}
              onChange={(e) =>
                onUpdateProfile({ ...profile, forceFreeform: e.target.checked })
              }
              className="h-4 w-4 rounded border-white/20 bg-white/10 accent-blue-500"
            />
            <span>Forzar ventanas libres (Freeform / DeX)</span>
          </label>
          <button
            type="button"
            onClick={applyCustomProfile}
            className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 whitespace-nowrap"
          >
            Aplicar medidas
          </button>
        </div>
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
        <button
          type="button"
          onClick={onConnectUsb}
          className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap"
        >
          <Usb className="h-3.5 w-3.5" />
          <span>{phase === 'streaming' ? 'Reconectar Display USB' : 'Conectar por USB'}</span>
        </button>
        <button
          type="button"
          onClick={onStartDemo}
          className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 whitespace-nowrap"
        >
          <Play className="h-3.5 w-3.5 text-blue-400" />
          <span>Simulador</span>
        </button>
        {(phase === 'streaming' || phase === 'companion_missing' || mode === 'demo') && (
          <button
            type="button"
            onClick={onDisconnect}
            className="ml-auto rounded-xl px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-500/15 whitespace-nowrap"
          >
            Desconectar
          </button>
        )}
      </div>
    </div>
  );
};
