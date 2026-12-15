import React, { useMemo, useState } from 'react';
import {
  AppWindow,
  Clipboard,
  Globe,
  Images,
  Keyboard,
  Monitor,
  MousePointer2,
  PlayCircle,
  Search,
  Settings,
  SlidersHorizontal,
  Terminal,
} from 'lucide-react';
import type { AndroidAppEntry, WindowId } from '../types/secondex';

interface DexAppLauncherProps {
  isOpen: boolean;
  apps: AndroidAppEntry[];
  onClose: () => void;
  onLaunchAndroidApp: (packageName: string) => void;
  onOpenWindow: (id: WindowId) => void;
}

function getAppIcon(category: AndroidAppEntry['category'], packageName: string) {
  if (packageName.includes('termux')) return Terminal;
  switch (category) {
    case 'browser':
      return Globe;
    case 'media':
      return PlayCircle;
    case 'system':
      return Settings;
    default:
      return AppWindow;
  }
}

export const DexAppLauncher: React.FC<DexAppLauncherProps> = ({
  isOpen,
  apps,
  onClose,
  onLaunchAndroidApp,
  onOpenWindow,
}) => {
  const [query, setQuery] = useState('');

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) => a.label.toLowerCase().includes(q) || a.packageName.toLowerCase().includes(q)
    );
  }, [apps, query]);

  if (!isOpen) return null;

  const tools: { id: WindowId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'virtual-monitor', label: 'Monitor Virtual', icon: Monitor },
    { id: 'keyboard', label: 'Teclado Virtual', icon: Keyboard },
    { id: 'trackpad', label: 'Trackpad', icon: MousePointer2 },
    { id: 'clipboard', label: 'Portapapeles', icon: Clipboard },
    { id: 'captures', label: 'Capturas', icon: Images },
    { id: 'connection', label: 'Perfil USB', icon: SlidersHorizontal },
  ];

  return (
    <div
      className="fixed inset-0 z-40"
      onClick={onClose}
      role="dialog"
      aria-label="Lanzador de aplicaciones SeconDex"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="dex-glass-elevated fixed bottom-16 left-4 flex max-h-[72vh] w-[420px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl p-4"
      >
        <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar aplicación para abrir en pantalla virtual..."
            className="w-full bg-transparent text-xs text-slate-100 outline-none placeholder:text-slate-400"
          />
        </div>

        <div className="dex-scrollbar mt-4 flex-1 space-y-5 overflow-y-auto pr-1">
          <div>
            <h3 className="mb-2.5 text-xs font-semibold text-slate-300">
              Aplicaciones en Display Virtual
            </h3>
            {filteredApps.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                No se encontraron aplicaciones con ese criterio.
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {filteredApps.map((app) => {
                  const Icon = getAppIcon(app.category, app.packageName);
                  return (
                    <button
                      key={app.packageName}
                      type="button"
                      onClick={() => {
                        onLaunchAndroidApp(app.packageName);
                        onClose();
                      }}
                      className="flex flex-col items-center gap-2 rounded-xl border border-transparent bg-white/[0.03] p-3 text-center transition-colors hover:border-white/15 hover:bg-white/10"
                    >
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/20 text-blue-300">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="w-full truncate text-xs font-medium text-slate-200">
                        {app.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t border-white/10 pt-4">
            <h3 className="mb-2.5 text-xs font-semibold text-slate-300">
              Herramientas SeconDex
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {tools.map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => {
                      onOpenWindow(tool.id);
                      onClose();
                    }}
                    className="flex flex-col items-center gap-1.5 rounded-xl bg-white/[0.03] p-2.5 text-center transition-colors hover:bg-white/10"
                  >
                    <Icon className="h-4 w-4 text-slate-200" />
                    <span className="w-full truncate text-[11px] font-medium text-slate-300">
                      {tool.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
