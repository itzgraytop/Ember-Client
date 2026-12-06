import React from 'react';
import { AlertTriangle, CheckCircle2, Download, ExternalLink, ShieldCheck, X } from 'lucide-react';
import type { InstallReviewPlan, Profile } from '../../shared/types';

interface InstallReviewModalProps {
  plan: InstallReviewPlan;
  profile: Profile;
  installing: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const InstallReviewModal: React.FC<InstallReviewModalProps> = ({
  plan,
  profile,
  installing,
  onConfirm,
  onCancel,
}) => {
  const isModpack = plan.target.contentType === 'modpack';

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Review Installation">
      <div className="modal-panel">
        <div className="row-between" style={{ marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>Review Before Installing</h2>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              {isModpack
                ? 'Will create a new isolated profile for this modpack'
                : `Target Profile: ${profile.name} (${profile.minecraftVersion} • ${profile.loader})`}
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onCancel} disabled={installing}>
            <X size={15} />
          </button>
        </div>

        <div className="stack">
          <div className="card-elevated row">
            {plan.target.iconUrl && (
              <img
                src={plan.target.iconUrl}
                alt=""
                style={{ width: 44, height: 44, borderRadius: 8, objectFit: 'cover' }}
              />
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 15 }}>{plan.target.title}</div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                File: <code>{plan.version.fileName}</code> ({Math.max(1, Math.round(plan.version.fileSize / 1024))} KB)
              </div>
              <div className="row" style={{ marginTop: 4, flexWrap: 'wrap' }}>
                <span className="badge">{plan.target.provider}</span>
                <span className="badge">v{plan.version.versionNumber}</span>
              </div>
            </div>
          </div>

          {/* Compatibility */}
          {plan.compatible ? (
            <div className="banner banner-success">
              <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                Compatibility verified for{' '}
                {isModpack
                  ? 'modpack installation (new isolated profile).'
                  : `Minecraft ${profile.minecraftVersion} (${profile.loader}).`}
              </div>
            </div>
          ) : (
            <div className="banner banner-danger">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>Compatibility Issue Detected</div>
                {plan.compatibilityReasons.map((r, i) => (
                  <div key={i}>{r}</div>
                ))}
                {plan.version.thirdPartyBlocked && plan.version.manualDownloadUrl && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ marginTop: 8 }}
                    onClick={() => void window.ember.system.openExternal(plan.version.manualDownloadUrl!)}
                  >
                    <ExternalLink size={13} />
                    Open Official CurseForge File Page
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Duplicates & Conflicts */}
          {plan.duplicates.length > 0 && (
            <div className="banner banner-warning">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <div style={{ fontWeight: 700 }}>Already Installed / Duplicate Warning</div>
                {plan.duplicates.map((d, i) => (
                  <div key={i}>{d}</div>
                ))}
              </div>
            </div>
          )}

          {plan.conflicts.length > 0 && (
            <div className="banner banner-danger">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <div style={{ fontWeight: 700 }}>Potential Mod Conflict</div>
                {plan.conflicts.map((c, i) => (
                  <div key={i}>{c}</div>
                ))}
              </div>
            </div>
          )}

          {/* Required Dependencies */}
          {plan.requiredDependencies.length > 0 && (
            <div className="card-elevated">
              <div className="field-label">Required Dependencies ({plan.requiredDependencies.length})</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {plan.requiredDependencies.map((dep) => (
                  <div key={dep.projectId} className="row-between" style={{ fontSize: 12.5 }}>
                    <span>{dep.title}</span>
                    {dep.alreadyInstalled ? (
                      <span className="badge badge-success">Already Installed</span>
                    ) : dep.version ? (
                      <span className="badge badge-accent">Will Auto-Install ({dep.version.versionNumber})</span>
                    ) : (
                      <span className="badge badge-warning">Missing compatible release</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {plan.willCreateBackup && !isModpack && (
            <div className="banner">
              <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                Ember Client will automatically create a recovery backup of <strong>{profile.name}</strong> before modifying its files.
              </div>
            </div>
          )}

          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
            <button type="button" className="btn" onClick={onCancel} disabled={installing}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={installing || !plan.version.downloadUrl || (!plan.compatible && !isModpack)}
              onClick={onConfirm}
            >
              <Download size={15} />
              {installing ? 'Installing...' : isModpack ? 'Create Modpack Profile' : 'Confirm & Install'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
