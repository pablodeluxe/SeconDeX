import React, { useRef } from 'react';
import { Maximize2, Minimize2, Minus, X } from 'lucide-react';
import type { FloatingWindowState, WindowId } from '../types/secondex';

interface FloatingWindowProps {
  win: FloatingWindowState;
  isFocused: boolean;
  onFocus: (id: WindowId) => void;
  onMove: (id: WindowId, x: number, y: number) => void;
  onResize: (id: WindowId, x: number, y: number, width: number, height: number) => void;
  onMinimize: (id: WindowId) => void;
  onToggleMaximize: (id: WindowId) => void;
  onClose: (id: WindowId) => void;
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
}

const TASKBAR_HEIGHT = 56;

export const FloatingWindow: React.FC<FloatingWindowProps> = ({
  win,
  isFocused,
  onFocus,
  onMove,
  onResize,
  onMinimize,
  onToggleMaximize,
  onClose,
  headerExtra,
  children,
}) => {
  const dragStateRef = useRef<{
    type: 'move' | 'resize';
    dir?: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  if (!win.isOpen || win.isMinimized) return null;

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (win.isMaximized) return;
    if ((e.target as HTMLElement).closest('button, input, select, a')) return;
    e.preventDefault();
    onFocus(win.id);

    const state = {
      type: 'move' as const,
      startX: e.clientX,
      startY: e.clientY,
      origX: win.x,
      origY: win.y,
      origW: win.width,
      origH: win.height,
    };
    dragStateRef.current = state;

    const handleMove = (ev: PointerEvent) => {
      if (!dragStateRef.current) return;
      const dx = ev.clientX - dragStateRef.current.startX;
      const dy = ev.clientY - dragStateRef.current.startY;
      const maxX = Math.max(0, window.innerWidth - 160);
      const maxY = Math.max(0, window.innerHeight - TASKBAR_HEIGHT - 44);
      const nextX = Math.max(-win.width + 160, Math.min(maxX, dragStateRef.current.origX + dx));
      const nextY = Math.max(0, Math.min(maxY, dragStateRef.current.origY + dy));
      onMove(win.id, nextX, nextY);
    };

    const handleUp = () => {
      dragStateRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const startResize = (dir: string) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (win.isMaximized) return;
    e.preventDefault();
    e.stopPropagation();
    onFocus(win.id);

    dragStateRef.current = {
      type: 'resize',
      dir,
      startX: e.clientX,
      startY: e.clientY,
      origX: win.x,
      origY: win.y,
      origW: win.width,
      origH: win.height,
    };

    const handleMove = (ev: PointerEvent) => {
      const current = dragStateRef.current;
      if (!current || !current.dir) return;
      const dx = ev.clientX - current.startX;
      const dy = ev.clientY - current.startY;

      let nextX = current.origX;
      let nextY = current.origY;
      let nextW = current.origW;
      let nextH = current.origH;

      if (current.dir.includes('e')) {
        nextW = Math.max(win.minWidth, current.origW + dx);
      }
      if (current.dir.includes('s')) {
        const maxH = window.innerHeight - TASKBAR_HEIGHT - current.origY;
        nextH = Math.min(maxH, Math.max(win.minHeight, current.origH + dy));
      }
      if (current.dir.includes('w')) {
        const proposedW = Math.max(win.minWidth, current.origW - dx);
        nextX = current.origX + (current.origW - proposedW);
        nextW = proposedW;
      }
      if (current.dir.includes('n')) {
        const proposedH = Math.max(win.minHeight, current.origH - dy);
        const proposedY = Math.max(0, current.origY + (current.origH - proposedH));
        nextH = current.origY + current.origH - proposedY;
        nextY = proposedY;
      }

      onResize(win.id, nextX, nextY, nextW, nextH);
    };

    const handleUp = () => {
      dragStateRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const style: React.CSSProperties = win.isMaximized
    ? {
        left: 0,
        top: 0,
        width: '100vw',
        height: `calc(100vh - ${TASKBAR_HEIGHT}px)`,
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
    <section
      aria-label={win.title}
      style={style}
      onPointerDown={() => onFocus(win.id)}
      className={`fixed flex flex-col overflow-hidden transition-[box-shadow,border-color] duration-150 ${
        win.isMaximized ? 'rounded-none' : 'rounded-2xl'
      } ${
        isFocused
          ? 'dex-glass-elevated border-white/20'
          : 'dex-glass border-white/10 opacity-95'
      }`}
    >
      <div
        onPointerDown={startDrag}
        onDoubleClick={() => onToggleMaximize(win.id)}
        className="flex h-11 shrink-0 select-none items-center justify-between gap-4 border-b border-white/10 bg-white/[0.03] px-4 cursor-grab active:cursor-grabbing"
      >
        <div className="flex min-w-0 items-center gap-3">
          <h2 className="truncate font-display text-sm font-semibold tracking-wide text-slate-100">
            {win.title}
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {headerExtra}
          <button
            type="button"
            onClick={() => onMinimize(win.id)}
            aria-label={`Minimizar ${win.title}`}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onToggleMaximize(win.id)}
            aria-label={win.isMaximized ? `Restaurar ${win.title}` : `Maximizar ${win.title}`}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            {win.isMaximized ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onClose(win.id)}
            aria-label={`Cerrar ${win.title}`}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-red-500/20 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 min-h-0 overflow-hidden">{children}</div>

      {!win.isMaximized && (
        <>
          <div onPointerDown={startResize('n')} className="absolute inset-x-3 top-0 h-1.5 cursor-n-resize" />
          <div onPointerDown={startResize('s')} className="absolute inset-x-3 bottom-0 h-1.5 cursor-s-resize" />
          <div onPointerDown={startResize('w')} className="absolute inset-y-3 left-0 w-1.5 cursor-w-resize" />
          <div onPointerDown={startResize('e')} className="absolute inset-y-3 right-0 w-1.5 cursor-e-resize" />
          <div onPointerDown={startResize('nw')} className="absolute left-0 top-0 h-3 w-3 cursor-nw-resize" />
          <div onPointerDown={startResize('ne')} className="absolute right-0 top-0 h-3 w-3 cursor-ne-resize" />
          <div onPointerDown={startResize('sw')} className="absolute bottom-0 left-0 h-3 w-3 cursor-sw-resize" />
          <div onPointerDown={startResize('se')} className="absolute bottom-0 right-0 h-3.5 w-3.5 cursor-se-resize" />
        </>
      )}
    </section>
  );
};
