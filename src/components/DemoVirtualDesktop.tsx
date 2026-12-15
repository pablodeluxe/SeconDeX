import React, { useRef } from 'react';
import {
  AppWindow,
  ArrowLeft,
  Calculator,
  Circle,
  FileText,
  FolderOpen,
  Globe,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Minus,
  Settings,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import type {
  DemoDesktopWindow,
  DemoVirtualAppState,
  VirtualDisplayProfile,
} from '../types/secondex';

interface DemoVirtualDesktopProps {
  profile: VirtualDisplayProfile;
  demoState: DemoVirtualAppState;
  onDemoUpdate: (updater: (prev: DemoVirtualAppState) => DemoVirtualAppState) => void;
  onOpenApp: (packageName: string) => void;
}

const DEMO_APP_META: Record<
  string,
  { title: string; icon: React.ComponentType<{ className?: string }> }
> = {
  'com.android.chrome': { title: 'Navegador Web', icon: Globe },
  'com.google.android.apps.docs': { title: 'Notas y Docs', icon: FileText },
  'com.termux': { title: 'Terminal ADB', icon: Terminal },
  'com.sec.android.app.myfiles': { title: 'Archivos', icon: FolderOpen },
  'com.google.android.calculator': { title: 'Calculadora', icon: Calculator },
  'com.android.settings': { title: 'Ajustes del Display', icon: Settings },
};

const VIRTUAL_TASKBAR_H = 44;

export const DemoVirtualDesktop: React.FC<DemoVirtualDesktopProps> = ({
  profile,
  demoState,
  onDemoUpdate,
  onOpenApp,
}) => {
  const desktopRef = useRef<HTMLDivElement | null>(null);

  const focusWin = (id: string) => {
    onDemoUpdate((prev) => {
      const maxZ = prev.windows.reduce((acc, w) => Math.max(acc, w.zIndex), 10);
      return {
        ...prev,
        focusedWindowId: id,
        windows: prev.windows.map((w) =>
          w.id === id ? { ...w, isMinimized: false, zIndex: maxZ + 1 } : w
        ),
      };
    });
  };

  const minimizeWin = (id: string) => {
    onDemoUpdate((prev) => ({
      ...prev,
      focusedWindowId: prev.focusedWindowId === id ? null : prev.focusedWindowId,
      windows: prev.windows.map((w) => (w.id === id ? { ...w, isMinimized: true } : w)),
    }));
  };

  const toggleMaximizeWin = (id: string) => {
    onDemoUpdate((prev) => {
      const maxZ = prev.windows.reduce((acc, w) => Math.max(acc, w.zIndex), 10);
      return {
        ...prev,
        focusedWindowId: id,
        windows: prev.windows.map((w) =>
          w.id === id ? { ...w, isMaximized: !w.isMaximized, zIndex: maxZ + 1 } : w
        ),
      };
    });
  };

  const closeWin = (id: string) => {
    onDemoUpdate((prev) => ({
      ...prev,
      focusedWindowId: prev.focusedWindowId === id ? null : prev.focusedWindowId,
      windows: prev.windows.filter((w) => w.id !== id),
    }));
  };

  const startDragWindow = (win: DemoDesktopWindow) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (win.isMaximized) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    e.stopPropagation();
    focusWin(win.id);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = win.x;
    const origY = win.y;
    const bounds = desktopRef.current?.getBoundingClientRect();

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const maxX = Math.max(40, (bounds?.width || 900) - 120);
      const maxY = Math.max(20, (bounds?.height || 500) - VIRTUAL_TASKBAR_H - 40);
      const nextX = Math.max(0, Math.min(maxX, origX + dx));
      const nextY = Math.max(0, Math.min(maxY, origY + dy));

      onDemoUpdate((prev) => ({
        ...prev,
        windows: prev.windows.map((w) =>
          w.id === win.id ? { ...w, x: nextX, y: nextY } : w
        ),
      }));
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startResizeWindow =
    (win: DemoDesktopWindow, dir: string) => (e: React.PointerEvent<HTMLDivElement>) => {
      if (win.isMaximized) return;
      e.preventDefault();
      e.stopPropagation();
      focusWin(win.id);

      const startX = e.clientX;
      const startY = e.clientY;
      const origX = win.x;
      const origY = win.y;
      const origW = win.width;
      const origH = win.height;
      const bounds = desktopRef.current?.getBoundingClientRect();
      const desktopH = bounds?.height || 520;

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;

        let nextX = origX;
        let nextY = origY;
        let nextW = origW;
        let nextH = origH;

        if (dir.includes('e')) {
          nextW = Math.max(260, origW + dx);
        }
        if (dir.includes('s')) {
          const maxH = desktopH - VIRTUAL_TASKBAR_H - origY;
          nextH = Math.min(maxH, Math.max(180, origH + dy));
        }
        if (dir.includes('w')) {
          const w = Math.max(260, origW - dx);
          nextX = Math.max(0, origX + (origW - w));
          nextW = origX + origW - nextX;
        }
        if (dir.includes('n')) {
          const h = Math.max(180, origH - dy);
          nextY = Math.max(0, origY + (origH - h));
          nextH = origY + origH - nextY;
        }

        onDemoUpdate((prev) => ({
          ...prev,
          windows: prev.windows.map((w) =>
            w.id === win.id
              ? { ...w, x: nextX, y: nextY, width: nextW, height: nextH }
              : w
          ),
        }));
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

  const evaluateCalc = (expr: string) => {
    try {
      const sanitized = expr.replace(/[^0-9+\-*/(). ]/g, '');
      if (!sanitized.trim()) return '0';
      const fn = new Function(`"use strict"; return (${sanitized});`);
      const res = fn();
      return typeof res === 'number' && Number.isFinite(res) ? String(res) : 'Error';
    } catch {
      return 'Error';
    }
  };

  const shortcuts = Object.entries(DEMO_APP_META);

  return (
    <div
      ref={desktopRef}
      onPointerDown={() => {
        if (demoState.isDrawerOpen) {
          onDemoUpdate((prev) => ({ ...prev, isDrawerOpen: false }));
        }
      }}
      className="relative h-full w-full overflow-hidden bg-[radial-gradient(ellipse_at_top_right,_rgba(37,99,235,0.28),_transparent_55%),radial-gradient(ellipse_at_bottom_left,_rgba(15,23,42,0.9),_#070B14)] select-none"
    >
      {/* Desktop Icons inside Virtual DeX Screen */}
      <div className="grid w-24 grid-cols-1 gap-2 p-3">
        {shortcuts.map(([pkg, meta]) => {
          const Icon = meta.icon;
          return (
            <button
              key={pkg}
              type="button"
              onDoubleClick={() => onOpenApp(pkg)}
              onClick={() => onOpenApp(pkg)}
              className="flex flex-col items-center gap-1 rounded-lg p-1.5 text-center transition-colors hover:bg-white/10"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-slate-900/70 text-blue-300 shadow">
                <Icon className="h-4.5 w-4.5" />
              </div>
              <span className="line-clamp-2 text-[10px] font-medium leading-tight text-slate-200 drop-shadow">
                {meta.title}
              </span>
            </button>
          );
        })}
      </div>

      {/* Multi-Window Freeform Android Apps inside Virtual Display */}
      {demoState.windows.map((win) => {
        if (win.isMinimized) return null;
        const meta = DEMO_APP_META[win.packageName] || {
          title: win.title,
          icon: AppWindow,
        };
        const Icon = meta.icon;
        const isFocused = demoState.focusedWindowId === win.id;

        const winStyle: React.CSSProperties = win.isMaximized
          ? {
              left: 0,
              top: 0,
              width: '100%',
              height: `calc(100% - ${VIRTUAL_TASKBAR_H}px)`,
              zIndex: win.zIndex,
            }
          : {
              left: `${win.x}px`,
              top: `${win.y}px`,
              width: `${win.width}px`,
              height: `${win.height}px`,
              zIndex: win.zIndex,
            };

        return (
          <div
            key={win.id}
            style={winStyle}
            onPointerDown={(e) => {
              e.stopPropagation();
              focusWin(win.id);
            }}
            className={`absolute flex flex-col overflow-hidden border bg-slate-950/88 backdrop-blur-2xl transition-[box-shadow,border-color] duration-150 ${
              win.isMaximized ? 'rounded-none' : 'rounded-xl'
            } ${
              isFocused
                ? 'border-blue-400/50 shadow-[0_20px_50px_rgba(0,0,0,0.75)]'
                : 'border-white/15 shadow-xl opacity-95'
            }`}
          >
            {/* App Window Title Bar (Drag, Minimize, Maximize, Close) */}
            <div
              onPointerDown={startDragWindow(win)}
              onDoubleClick={() => toggleMaximizeWin(win.id)}
              className="flex h-9 shrink-0 items-center justify-between border-b border-white/10 bg-white/[0.05] px-3 cursor-grab active:cursor-grabbing"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Icon className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                <span className="truncate text-xs font-semibold text-slate-100">
                  {win.title}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => minimizeWin(win.id)}
                  aria-label={`Minimizar ${win.title}`}
                  className="flex h-6 w-6 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => toggleMaximizeWin(win.id)}
                  aria-label={win.isMaximized ? `Restaurar ${win.title}` : `Maximizar ${win.title}`}
                  className="flex h-6 w-6 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  {win.isMaximized ? (
                    <Minimize2 className="h-3 w-3" />
                  ) : (
                    <Maximize2 className="h-3 w-3" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => closeWin(win.id)}
                  aria-label={`Cerrar ${win.title}`}
                  className="flex h-6 w-6 items-center justify-center rounded-md text-slate-300 hover:bg-red-500/20 hover:text-red-300"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>

            {/* Interactive App Body */}
            <div className="dex-scrollbar flex-1 min-h-0 overflow-auto p-3 select-text">
              {win.packageName === 'com.google.android.apps.docs' && (
                <textarea
                  value={demoState.notesText}
                  onChange={(e) =>
                    onDemoUpdate((prev) => ({ ...prev, notesText: e.target.value }))
                  }
                  placeholder="Escribí aquí con tu teclado físico o el Teclado Virtual..."
                  className="h-full w-full resize-none rounded-lg border border-white/10 bg-white/[0.03] p-2.5 text-xs leading-relaxed text-slate-100 outline-none focus:border-blue-400/60"
                />
              )}

              {win.packageName === 'com.android.chrome' && (
                <div className="flex h-full flex-col gap-2.5">
                  <input
                    type="text"
                    value={demoState.browserUrl}
                    onChange={(e) =>
                      onDemoUpdate((prev) => ({ ...prev, browserUrl: e.target.value }))
                    }
                    className="w-full rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-blue-400"
                  />
                  <div className="flex-1 rounded-lg border border-white/10 bg-white/[0.02] p-3.5">
                    <h4 className="font-display text-sm font-semibold text-white">
                      Modo Ventana Libre (DeX)
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                      Podés arrastrar esta ventana desde la barra superior, modificar su tamaño desde cualquier borde o esquina, minimizarla a la barra inferior, maximizarla o abrir varias apps a la vez.
                    </p>
                  </div>
                </div>
              )}

              {win.packageName === 'com.termux' && (
                <div className="flex h-full flex-col justify-between rounded-lg border border-white/10 bg-black/55 p-2.5 font-mono text-[11px] text-emerald-300">
                  <div className="space-y-1 overflow-y-auto">
                    {demoState.terminalLines.map((line, i) => (
                      <div key={i}>{line}</div>
                    ))}
                  </div>
                  <div className="mt-2 flex items-center gap-1.5 border-t border-white/10 pt-1.5">
                    <span className="text-emerald-400">$</span>
                    <input
                      type="text"
                      placeholder="help, displays, clear..."
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const val = e.currentTarget.value.trim();
                          e.currentTarget.value = '';
                          if (!val) return;
                          onDemoUpdate((prev) => {
                            if (val === 'clear') {
                              return { ...prev, terminalLines: ['$ ready'] };
                            }
                            const reply =
                              val === 'displays'
                                ? `Display #2: ${profile.width}x${profile.height} @ ${profile.dpi}dpi (Freeform)`
                                : val === 'help'
                                ? 'Comandos: displays, clear'
                                : `Ejecutado en display virtual: ${val}`;
                            return {
                              ...prev,
                              terminalLines: [...prev.terminalLines, `$ ${val}`, reply],
                            };
                          });
                        }
                      }}
                      className="flex-1 bg-transparent text-[11px] text-slate-100 outline-none placeholder:text-slate-500"
                    />
                  </div>
                </div>
              )}

              {win.packageName === 'com.google.android.calculator' && (
                <div className="flex h-full flex-col justify-between gap-2">
                  <div className="rounded-lg border border-white/10 bg-white/[0.04] p-2 text-right">
                    <div className="font-mono text-[11px] text-slate-400">
                      {demoState.calculatorExpr || '0'}
                    </div>
                    <div className="font-mono text-lg font-semibold text-white">
                      {demoState.calculatorResult}
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', 'C', '0', '=', '+'].map(
                      (btn) => (
                        <button
                          key={btn}
                          type="button"
                          onClick={() =>
                            onDemoUpdate((prev) => {
                              if (btn === 'C') {
                                return { ...prev, calculatorExpr: '', calculatorResult: '0' };
                              }
                              if (btn === '=') {
                                return {
                                  ...prev,
                                  calculatorResult: evaluateCalc(prev.calculatorExpr),
                                };
                              }
                              return {
                                ...prev,
                                calculatorExpr: prev.calculatorExpr + btn,
                              };
                            })
                          }
                          className={`rounded-md py-1.5 font-mono text-xs font-semibold ${
                            btn === '='
                              ? 'bg-blue-600 text-white hover:bg-blue-500'
                              : 'border border-white/10 bg-white/[0.05] text-slate-100 hover:bg-white/10'
                          }`}
                        >
                          {btn}
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}

              {win.packageName === 'com.sec.android.app.myfiles' && (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={demoState.filesFilter}
                    onChange={(e) =>
                      onDemoUpdate((prev) => ({ ...prev, filesFilter: e.target.value }))
                    }
                    placeholder="Filtrar archivos..."
                    className="w-full rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs text-slate-100 outline-none focus:border-blue-400"
                  />
                  <div className="divide-y divide-white/10 rounded-lg border border-white/10">
                    {[
                      { name: 'Presentacion_DeX.pdf', size: '4.2 MB' },
                      { name: 'Captura_Display.png', size: '1.8 MB' },
                      { name: 'Notas_Reunion.md', size: '28 KB' },
                    ]
                      .filter((f) =>
                        f.name.toLowerCase().includes(demoState.filesFilter.toLowerCase())
                      )
                      .map((file) => (
                        <div
                          key={file.name}
                          className="flex items-center justify-between px-2.5 py-1.5 text-xs"
                        >
                          <span className="text-slate-200">{file.name}</span>
                          <span className="font-mono text-[11px] text-slate-400">{file.size}</span>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {win.packageName === 'com.android.settings' && (
                <div className="space-y-2 text-xs text-slate-300">
                  <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
                    <span>Resolución virtual</span>
                    <span className="font-mono text-white">
                      {profile.width}×{profile.height}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
                    <span>Densidad DPI</span>
                    <span className="font-mono text-white">{profile.dpi} DPI</span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
                    <span>Modo ventanas</span>
                    <span className="text-emerald-400">Freeform activo</span>
                  </div>
                </div>
              )}
            </div>

            {/* 8-directional Resize Handles */}
            {!win.isMaximized && (
              <>
                <div onPointerDown={startResizeWindow(win, 'n')} className="absolute inset-x-2 top-0 h-1 cursor-n-resize" />
                <div onPointerDown={startResizeWindow(win, 's')} className="absolute inset-x-2 bottom-0 h-1 cursor-s-resize" />
                <div onPointerDown={startResizeWindow(win, 'w')} className="absolute inset-y-2 left-0 w-1 cursor-w-resize" />
                <div onPointerDown={startResizeWindow(win, 'e')} className="absolute inset-y-2 right-0 w-1 cursor-e-resize" />
                <div onPointerDown={startResizeWindow(win, 'nw')} className="absolute left-0 top-0 h-2.5 w-2.5 cursor-nw-resize" />
                <div onPointerDown={startResizeWindow(win, 'ne')} className="absolute right-0 top-0 h-2.5 w-2.5 cursor-ne-resize" />
                <div onPointerDown={startResizeWindow(win, 'sw')} className="absolute bottom-0 left-0 h-2.5 w-2.5 cursor-sw-resize" />
                <div onPointerDown={startResizeWindow(win, 'se')} className="absolute bottom-0 right-0 h-3 w-3 cursor-se-resize" />
              </>
            )}
          </div>
        );
      })}

      {/* Internal Virtual DeX App Drawer */}
      {demoState.isDrawerOpen && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-12 left-3 z-50 w-72 rounded-xl border border-white/15 bg-slate-900/90 p-3 shadow-2xl backdrop-blur-2xl"
        >
          <div className="mb-2 text-xs font-semibold text-slate-200">
            Aplicaciones del Display Virtual
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {shortcuts.map(([pkg, meta]) => {
              const Icon = meta.icon;
              return (
                <button
                  key={pkg}
                  type="button"
                  onClick={() => {
                    onOpenApp(pkg);
                    onDemoUpdate((prev) => ({ ...prev, isDrawerOpen: false }));
                  }}
                  className="flex flex-col items-center gap-1 rounded-lg p-2 text-center hover:bg-white/10"
                >
                  <Icon className="h-5 w-5 text-blue-300" />
                  <span className="w-full truncate text-[10px] text-slate-200">
                    {meta.title}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Internal DeX Taskbar inside the Virtual Display */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{ height: `${VIRTUAL_TASKBAR_H}px` }}
        className="absolute inset-x-0 bottom-0 z-40 flex items-center justify-between gap-2 border-t border-white/10 bg-slate-950/80 px-3 backdrop-blur-xl"
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() =>
              onDemoUpdate((prev) => ({ ...prev, isDrawerOpen: !prev.isDrawerOpen }))
            }
            aria-label="Abrir menú de apps del display virtual"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-slate-200 hover:bg-blue-600 hover:text-white"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </button>

          {demoState.windows.map((win) => {
            const meta = DEMO_APP_META[win.packageName] || {
              title: win.title,
              icon: AppWindow,
            };
            const Icon = meta.icon;
            const active = !win.isMinimized && demoState.focusedWindowId === win.id;
            return (
              <button
                key={win.id}
                type="button"
                onClick={() => {
                  if (win.isMinimized || demoState.focusedWindowId !== win.id) {
                    focusWin(win.id);
                  } else {
                    minimizeWin(win.id);
                  }
                }}
                className={`flex h-7 max-w-[140px] items-center gap-1.5 rounded-lg px-2 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-blue-500/25 text-white border border-blue-400/40'
                    : 'bg-white/[0.05] text-slate-300 hover:bg-white/10'
                }`}
              >
                <Icon className="h-3 w-3 shrink-0 text-blue-400" />
                <span className="truncate">{win.title}</span>
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-1 text-slate-400">
          <button
            type="button"
            onClick={() => {
              if (demoState.focusedWindowId) minimizeWin(demoState.focusedWindowId);
            }}
            aria-label="Atrás"
            className="flex h-6 w-6 items-center justify-center rounded hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() =>
              onDemoUpdate((prev) => ({
                ...prev,
                windows: prev.windows.map((w) => ({ ...w, isMinimized: true })),
                focusedWindowId: null,
              }))
            }
            aria-label="Inicio"
            className="flex h-6 w-6 items-center justify-center rounded hover:bg-white/10 hover:text-white"
          >
            <Circle className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() =>
              onDemoUpdate((prev) => ({
                ...prev,
                windows: prev.windows.map((w) => ({ ...w, isMinimized: false })),
              }))
            }
            aria-label="Mostrar todas las ventanas"
            className="flex h-6 w-6 items-center justify-center rounded hover:bg-white/10 hover:text-white"
          >
            <Square className="h-2.5 w-2.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
