import React, { useState } from 'react';
import { Check, Copy, Download, Send, Trash2 } from 'lucide-react';
import type { CaptureEntry } from '../types/secondex';

interface ClipboardPanelProps {
  deviceClipboard: string;
  onSendClipboardToDevice: (text: string) => void;
}

export const ClipboardPanel: React.FC<ClipboardPanelProps> = ({
  deviceClipboard,
  onSendClipboardToDevice,
}) => {
  const [draft, setDraft] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCopyReceived = async () => {
    if (!deviceClipboard) return;
    await navigator.clipboard.writeText(deviceClipboard).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="flex h-full flex-col gap-3.5 p-4 text-xs">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-slate-300">
          <span className="font-medium">Último texto recibido del dispositivo</span>
          {deviceClipboard && (
            <button
              type="button"
              onClick={handleCopyReceived}
              className="flex items-center gap-1 rounded-md bg-white/5 px-2 py-1 text-slate-200 hover:bg-white/10"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              <span>{copied ? 'Copiado' : 'Copiar'}</span>
            </button>
          )}
        </div>
        <div className="min-h-[60px] rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-slate-200">
          {deviceClipboard || (
            <span className="text-slate-500">Aún no se recibió texto desde el teléfono.</span>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-1.5">
        <label className="font-medium text-slate-300">Enviar texto al portapapeles del teléfono</label>
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Pegá un enlace o texto para enviarlo al display virtual..."
          className="flex-1 resize-none rounded-xl border border-white/15 bg-white/5 p-2.5 text-slate-100 outline-none focus:border-blue-400"
        />
        <button
          type="button"
          onClick={() => {
            if (!draft.trim()) return;
            onSendClipboardToDevice(draft);
            setDraft('');
          }}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500"
        >
          <Send className="h-3.5 w-3.5" />
          <span>Enviar al dispositivo</span>
        </button>
      </div>
    </div>
  );
};

interface CapturesPanelProps {
  captures: CaptureEntry[];
  onDeleteCapture: (id: string) => void;
  onTakeSnapshot: () => void;
}

export const CapturesPanel: React.FC<CapturesPanelProps> = ({
  captures,
  onDeleteCapture,
  onTakeSnapshot,
}) => {
  return (
    <div className="flex h-full flex-col gap-3 p-4 text-xs">
      <div className="flex items-center justify-between">
        <span className="text-slate-300">
          {captures.length === 0
            ? 'Sin capturas en esta sesión'
            : `${captures.length} captura${captures.length === 1 ? '' : 's'} guardada${captures.length === 1 ? '' : 's'}`}
        </span>
        <button
          type="button"
          onClick={onTakeSnapshot}
          className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-500"
        >
          Nueva captura
        </button>
      </div>

      <div className="dex-scrollbar flex-1 space-y-2.5 overflow-y-auto pr-1">
        {captures.map((item) => (
          <div
            key={item.id}
            className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]"
          >
            <img
              src={item.dataUrl}
              alt={`Captura ${item.width}x${item.height}`}
              className="aspect-video w-full bg-black/50 object-contain"
            />
            <div className="flex items-center justify-between px-3 py-2">
              <span className="font-mono text-[11px] text-slate-300">
                {item.width}×{item.height} ·{' '}
                {new Date(item.timestamp).toLocaleTimeString('es-AR', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
              <div className="flex items-center gap-1.5">
                <a
                  href={item.dataUrl}
                  download={`secondex-${item.timestamp}.png`}
                  aria-label="Descargar captura"
                  className="rounded-md p-1 text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => onDeleteCapture(item.id)}
                  aria-label="Eliminar captura"
                  className="rounded-md p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
