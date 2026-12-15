import React, { useState } from 'react';
import { ArrowLeft, Circle, CornerDownLeft, Delete, Square, Volume1, Volume2 } from 'lucide-react';
import { AndroidKeyCode } from '@yume-chan/scrcpy';

interface VirtualKeyboardPanelProps {
  onTypeText: (text: string) => void;
  onSendKeyCode: (keyCode: AndroidKeyCode) => void;
}

const ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'ñ'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.', '/'],
];

export const VirtualKeyboardPanel: React.FC<VirtualKeyboardPanelProps> = ({
  onTypeText,
  onSendKeyCode,
}) => {
  const [shift, setShift] = useState(false);

  const handleChar = (ch: string) => {
    const output = shift ? ch.toUpperCase() : ch;
    onTypeText(output);
    if (shift) setShift(false);
  };

  return (
    <div className="flex h-full flex-col justify-between gap-2.5 p-3.5 select-none">
      {/* Quick Android Hardware / System Keys */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/10 pb-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSendKeyCode(AndroidKeyCode.AndroidBack)}
            className="flex items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 py-1 text-xs text-slate-200 hover:bg-white/15"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Atrás</span>
          </button>
          <button
            type="button"
            onClick={() => onSendKeyCode(AndroidKeyCode.AndroidHome)}
            className="flex items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 py-1 text-xs text-slate-200 hover:bg-white/15"
          >
            <Circle className="h-3.5 w-3.5" />
            <span>Inicio</span>
          </button>
          <button
            type="button"
            onClick={() => onSendKeyCode(AndroidKeyCode.AndroidAppSwitch)}
            className="flex items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 py-1 text-xs text-slate-200 hover:bg-white/15"
          >
            <Square className="h-3 w-3" />
            <span>Recientes</span>
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSendKeyCode(AndroidKeyCode.Escape)}
            className="rounded-lg bg-white/[0.06] px-2.5 py-1 font-mono text-xs text-slate-200 hover:bg-white/15"
          >
            Esc
          </button>
          <button
            type="button"
            onClick={() => onSendKeyCode(AndroidKeyCode.Tab)}
            className="rounded-lg bg-white/[0.06] px-2.5 py-1 font-mono text-xs text-slate-200 hover:bg-white/15"
          >
            Tab
          </button>
          <button
            type="button"
            onClick={() => onSendKeyCode(AndroidKeyCode.VolumeDown)}
            aria-label="Bajar volumen"
            className="rounded-lg bg-white/[0.06] p-1.5 text-slate-200 hover:bg-white/15"
          >
            <Volume1 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onSendKeyCode(AndroidKeyCode.VolumeUp)}
            aria-label="Subir volumen"
            className="rounded-lg bg-white/[0.06] p-1.5 text-slate-200 hover:bg-white/15"
          >
            <Volume2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Keyboard Rows */}
      <div className="flex flex-1 flex-col justify-center gap-1.5">
        {ROWS.map((row, idx) => (
          <div key={idx} className="grid grid-cols-10 gap-1.5">
            {row.map((char) => (
              <button
                key={char}
                type="button"
                onClick={() => handleChar(char)}
                className="flex h-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-xs font-medium text-slate-100 transition-colors hover:bg-white/15 active:bg-blue-600/60"
              >
                {shift ? char.toUpperCase() : char}
              </button>
            ))}
          </div>
        ))}

        <div className="grid grid-cols-10 gap-1.5">
          <button
            type="button"
            onClick={() => setShift((s) => !s)}
            className={`col-span-2 flex h-8 items-center justify-center rounded-lg border text-xs font-medium transition-colors ${
              shift
                ? 'border-blue-400 bg-blue-600/40 text-white'
                : 'border-white/10 bg-white/[0.06] text-slate-200 hover:bg-white/15'
            }`}
          >
            Shift
          </button>
          <button
            type="button"
            onClick={() => onTypeText(' ')}
            className="col-span-4 flex h-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-xs font-medium text-slate-300 hover:bg-white/15"
          >
            Espacio
          </button>
          <button
            type="button"
            onClick={() => onSendKeyCode(AndroidKeyCode.Backspace)}
            aria-label="Borrar"
            className="col-span-2 flex h-8 items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.06] text-xs text-slate-200 hover:bg-white/15"
          >
            <Delete className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onSendKeyCode(AndroidKeyCode.Enter)}
            aria-label="Enter"
            className="col-span-2 flex h-8 items-center justify-center gap-1 rounded-lg bg-blue-600 text-xs font-semibold text-white hover:bg-blue-500"
          >
            <CornerDownLeft className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
