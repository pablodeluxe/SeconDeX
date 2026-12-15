import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Circle, Square } from 'lucide-react';
import { AndroidMotionEventAction, AndroidMotionEventButton } from '@yume-chan/scrcpy';

interface TrackpadPanelProps {
  onPointerAction: (
    action: AndroidMotionEventAction,
    normX: number,
    normY: number,
    button: number
  ) => void;
  onScroll: (normX: number, normY: number, deltaX: number, deltaY: number) => void;
  onGestureSwipe: (fromX: number, fromY: number, toX: number, toY: number) => void;
  onNavAction: (action: 'back' | 'home' | 'recents') => void;
}

export const TrackpadPanel: React.FC<TrackpadPanelProps> = ({
  onPointerAction,
  onScroll,
  onGestureSwipe,
  onNavAction,
}) => {
  const cursorRef = useRef({ x: 0.5, y: 0.5 });
  const lastTouchRef = useRef<{ x: number; y: number } | null>(null);
  const movedRef = useRef(false);
  const [cursorUi, setCursorUi] = useState({ x: 50, y: 50 });

  const handlePadDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    lastTouchRef.current = { x: e.clientX, y: e.clientY };
    movedRef.current = false;
  };

  const handlePadMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!lastTouchRef.current) return;
    const dx = e.clientX - lastTouchRef.current.x;
    const dy = e.clientY - lastTouchRef.current.y;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
      movedRef.current = true;
    }
    lastTouchRef.current = { x: e.clientX, y: e.clientY };

    const rect = e.currentTarget.getBoundingClientRect();
    const nextX = Math.max(0.02, Math.min(0.98, cursorRef.current.x + dx / Math.max(120, rect.width)));
    const nextY = Math.max(0.02, Math.min(0.98, cursorRef.current.y + dy / Math.max(120, rect.height)));
    cursorRef.current = { x: nextX, y: nextY };
    setCursorUi({ x: Math.round(nextX * 100), y: Math.round(nextY * 100) });

    onPointerAction(AndroidMotionEventAction.HoverMove, nextX, nextY, AndroidMotionEventButton.None);
  };

  const handlePadUp = () => {
    if (!lastTouchRef.current) return;
    const wasTap = !movedRef.current;
    lastTouchRef.current = null;
    if (wasTap) {
      const { x, y } = cursorRef.current;
      onPointerAction(AndroidMotionEventAction.Down, x, y, AndroidMotionEventButton.Primary);
      window.setTimeout(() => {
        onPointerAction(AndroidMotionEventAction.Up, x, y, AndroidMotionEventButton.Primary);
      }, 35);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3 p-3.5 select-none">
      {/* Touchpad Surface */}
      <div
        onPointerDown={handlePadDown}
        onPointerMove={handlePadMove}
        onPointerUp={handlePadUp}
        onWheel={(e) => onScroll(cursorRef.current.x, cursorRef.current.y, e.deltaX, e.deltaY)}
        className="relative flex-1 cursor-none rounded-xl border border-white/15 bg-white/[0.04] transition-colors hover:border-blue-400/40"
      >
        <div className="pointer-events-none flex h-full flex-col items-center justify-center text-center text-xs text-slate-400">
          <span>Deslizá para mover el puntero</span>
          <span className="mt-0.5 text-[11px] text-slate-500">Toque para clic · Rueda para scroll</span>
        </div>
        <span
          style={{ left: `${cursorUi.x}%`, top: `${cursorUi.y}%` }}
          className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-blue-300 bg-blue-500/50"
        />
      </div>

      {/* Quick Touch Gestures */}
      <div className="grid grid-cols-4 gap-1.5">
        <button
          type="button"
          onClick={() => onGestureSwipe(0.5, 0.78, 0.5, 0.25)}
          className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] py-1.5 text-xs text-slate-200 hover:bg-white/10"
        >
          <ArrowUp className="h-3.5 w-3.5" />
          <span>Subir</span>
        </button>
        <button
          type="button"
          onClick={() => onGestureSwipe(0.5, 0.25, 0.5, 0.78)}
          className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] py-1.5 text-xs text-slate-200 hover:bg-white/10"
        >
          <ArrowDown className="h-3.5 w-3.5" />
          <span>Bajar</span>
        </button>
        <button
          type="button"
          onClick={() => onGestureSwipe(0.8, 0.5, 0.2, 0.5)}
          className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] py-1.5 text-xs text-slate-200 hover:bg-white/10"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Izq.</span>
        </button>
        <button
          type="button"
          onClick={() => onGestureSwipe(0.2, 0.5, 0.8, 0.5)}
          className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] py-1.5 text-xs text-slate-200 hover:bg-white/10"
        >
          <ArrowRight className="h-3.5 w-3.5" />
          <span>Der.</span>
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => onNavAction('back')}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-white/[0.06] py-1.5 text-xs text-slate-200 hover:bg-white/15"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Atrás</span>
        </button>
        <button
          type="button"
          onClick={() => onNavAction('home')}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-white/[0.06] py-1.5 text-xs text-slate-200 hover:bg-white/15"
        >
          <Circle className="h-3.5 w-3.5" />
          <span>Inicio</span>
        </button>
        <button
          type="button"
          onClick={() => onNavAction('recents')}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-white/[0.06] py-1.5 text-xs text-slate-200 hover:bg-white/15"
        >
          <Square className="h-3 w-3" />
          <span>Recientes</span>
        </button>
      </div>
    </div>
  );
};
