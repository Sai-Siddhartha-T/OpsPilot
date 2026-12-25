import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import ReactDiffViewer from 'react-diff-viewer-continued';
import { Columns2, FileDiff, Rows3, X } from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import { RiskBadge } from './RiskBadge.jsx';

const MAX_DIFF_CHARS = 12_000;

function formatPayload(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value.slice(0, MAX_DIFF_CHARS);
  try {
    const json = JSON.stringify(value, null, 2);
    return json.length > MAX_DIFF_CHARS ? `${json.slice(0, MAX_DIFF_CHARS)}\n... [truncated]` : json;
  } catch {
    return String(value);
  }
}

export function ApprovalDiffDialog({ open, onOpenChange, action }) {
  const [splitView, setSplitView] = useState(true);
  if (!action) return null;

  const oldValue = formatPayload(action.previousPayload ?? {});
  const newValue = formatPayload(action.payload ?? {});

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm" />
        <Dialog.Content className="glass-panel fixed left-1/2 top-1/2 z-[61] flex max-h-[85vh] w-[94vw] max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-border-strong p-5 shadow-2xl">
          <div className="mb-4 flex items-start justify-between gap-4 border-b border-border-subtle pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <FileDiff className="h-4 w-4 text-accent-cyan" />
                <Dialog.Title className="text-sm font-semibold text-white">
                  Inspect Proposed Changes
                </Dialog.Title>
                <RiskBadge level={action.riskLevel} />
                <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                  v{action.payloadVersion || 1}
                </span>
              </div>
              <Dialog.Description className="mt-1 text-xs text-slate-400">
                {action.title} • {action.actionType}
              </Dialog.Description>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setSplitView((v) => !v)}
              >
                {splitView ? <Rows3 className="h-3.5 w-3.5" /> : <Columns2 className="h-3.5 w-3.5" />}
                {splitView ? 'Unified' : 'Side-by-side'}
              </Button>
              <Dialog.Close asChild>
                <button
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                  aria-label="Close diff dialog"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
          </div>

          <div className="flex-1 overflow-auto rounded-xl border border-border-subtle bg-canvas">
            <ReactDiffViewer
              oldValue={oldValue}
              newValue={newValue}
              splitView={splitView}
              useDarkTheme
              leftTitle="Current / Before"
              rightTitle="Proposed / After"
              styles={{
                variables: {
                  dark: {
                    diffViewerBackground: '#07090F',
                    addedBackground: 'rgba(16, 185, 129, 0.14)',
                    removedBackground: 'rgba(244, 63, 94, 0.14)',
                    wordAddedBackground: 'rgba(16, 185, 129, 0.30)',
                    wordRemovedBackground: 'rgba(244, 63, 94, 0.30)',
                  },
                },
              }}
            />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
