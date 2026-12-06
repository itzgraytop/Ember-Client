import React, { useState } from 'react';
import { AlertTriangle, Check, Copy, FolderOpen, X } from 'lucide-react';
import type { CrashAnalysis } from '../../shared/types';

interface CrashModalProps {
  crash: CrashAnalysis;
  onClose: () => void;
}

export const CrashModal: React.FC<CrashModalProps> = ({ crash, onClose }) => {
  const [copied, setCopied] = useState(false);

  const copySummary = async () => {
    const text = [
      `Ember Client Crash Analysis`,
      `Summary: ${crash.summary}`,
      `Category: ${crash.category}`,
      `Exit Code: ${crash.exitCode ?? 'unknown'}`,
      `Likely Cause: ${crash.likelyCause}`,
      crash.suspectedMods.length > 0 ? `Suspected Mods: ${crash.suspectedMods.join(', ')}` : '',
      `Suggestions:\n${crash.suggestions.map((s) => `- ${s}`).join('\n')}`,
      `\nRecent Log Excerpt:\n${crash.logExcerpt.join('\n')}`,
    ]
      .filter(Boolean)
      .join('\n');

    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Crash Analysis">
      <div className="modal-panel" style={{ maxWidth: 760 }}>
        <div className="row-between" style={{ marginBottom: 14 }}>
          <div className="row">
            <AlertTriangle size={22} color="#ef4444" />
            <div>
              <h2 style={{ margin: 0, fontSize: 18 }}>Minecraft Crash & Conflict Assistant</h2>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Exit code {crash.exitCode ?? 'unknown'} • Category: {crash.category}
              </div>
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close crash dialog">
            <X size={15} />
          </button>
        </div>

        <div className="stack">
          <div className="banner banner-danger">
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>{crash.summary}</div>
              <div>{crash.likelyCause}</div>
            </div>
          </div>

          {crash.suspectedMods.length > 0 && (
            <div className="card-elevated">
              <div className="field-label">Suspected Mods / Components</div>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                {crash.suspectedMods.map((mod) => (
                  <span key={mod} className="badge badge-danger">
                    {mod}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="card-elevated">
            <div className="field-label">Recommended Next Steps</div>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13 }}>
              {crash.suggestions.map((s, idx) => (
                <li key={idx} style={{ marginBottom: 5 }}>
                  {s}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div className="row-between" style={{ marginBottom: 6 }}>
              <span className="field-label" style={{ marginBottom: 0 }}>
                Recent Output Excerpt
              </span>
              <div className="row">
                {crash.crashReportPath && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void window.ember.system.openPath(crash.crashReportPath!)}
                  >
                    <FolderOpen size={13} />
                    Open Crash Report
                  </button>
                )}
                <button type="button" className="btn btn-sm" onClick={() => void copySummary()}>
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  {copied ? 'Copied' : 'Copy Diagnostics'}
                </button>
              </div>
            </div>
            <div className="console-box">
              {crash.logExcerpt.length > 0
                ? crash.logExcerpt.join('\n')
                : 'No game console output was captured before exit.'}
            </div>
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
