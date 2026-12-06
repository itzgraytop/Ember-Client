import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Search,
  Upload,
  XCircle,
} from 'lucide-react';
import type {
  ContentProviderId,
  ContentSearchResult,
  ContentType,
  DownloadProgressEvent,
  InstallReviewPlan,
  NavSection,
  Profile,
  ProviderStatus,
} from '../../shared/types';
import { InstallReviewModal } from '../components/InstallReviewModal';

interface ModsPageProps {
  profiles: Profile[];
  selectedProfileId: string | null;
  onSelectProfile: (id: string) => void;
  initialSearchQuery?: string;
  onClearInitialQuery?: () => void;
  downloadProgress: DownloadProgressEvent | null;
  onRefreshProfiles: () => Promise<void>;
  onNavigate: (section: NavSection) => void;
  onNotify: (msg: string) => void;
}

export const ModsPage: React.FC<ModsPageProps> = ({
  profiles,
  selectedProfileId,
  onSelectProfile,
  initialSearchQuery,
  onClearInitialQuery,
  downloadProgress,
  onRefreshProfiles,
  onNavigate,
  onNotify,
}) => {
  const [providerStatuses, setProviderStatuses] = useState<ProviderStatus[]>([]);
  const [provider, setProvider] = useState<ContentProviderId | 'all'>('all');
  const [contentType, setContentType] = useState<ContentType>('mod');
  const [query, setQuery] = useState(initialSearchQuery ?? '');
  const [sort, setSort] = useState<'relevance' | 'downloads' | 'updated' | 'newest'>('downloads');
  const [matchProfile, setMatchProfile] = useState(true);

  const [results, setResults] = useState<ContentSearchResult[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [reviewPlan, setReviewPlan] = useState<InstallReviewPlan | null>(null);
  const [reviewLoadingId, setReviewLoadingId] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [lastFailedPlan, setLastFailedPlan] = useState<InstallReviewPlan | null>(null);

  const targetProfile = profiles.find((p) => p.id === selectedProfileId) ?? profiles[0] ?? null;

  useEffect(() => {
    window.ember.catalog
      .providerStatuses()
      .then(setProviderStatuses)
      .catch(() => setProviderStatuses([]));
  }, []);

  useEffect(() => {
    if (initialSearchQuery) {
      setQuery(initialSearchQuery);
      onClearInitialQuery?.();
    }
  }, [initialSearchQuery]);

  const runSearch = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await window.ember.catalog.search({
        provider,
        query,
        contentType,
        gameVersion: matchProfile && targetProfile ? targetProfile.minecraftVersion : undefined,
        loader:
          matchProfile && targetProfile && (contentType === 'mod' || contentType === 'modpack')
            ? targetProfile.loader
            : undefined,
        sort,
        limit: 24,
      });
      setResults(res.results);
      setWarnings(res.warnings);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runSearch();
  }, [provider, contentType, sort, matchProfile, targetProfile?.id]);

  const openInstallReview = async (item: ContentSearchResult) => {
    if (!targetProfile) {
      onNotify('Create or select a profile first.');
      return;
    }
    setReviewLoadingId(`${item.provider}:${item.projectId}`);
    try {
      const plan = await window.ember.catalog.reviewInstall(targetProfile.id, item);
      setReviewPlan(plan);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err));
    } finally {
      setReviewLoadingId(null);
    }
  };

  const confirmInstall = async (planToRun: InstallReviewPlan) => {
    setInstalling(true);
    setLastFailedPlan(null);
    try {
      const res = await window.ember.catalog.install(planToRun);
      setReviewPlan(null);
      await onRefreshProfiles();
      if (planToRun.target.contentType === 'modpack') {
        onSelectProfile(res.profile.id);
        onNotify(`Created isolated modpack profile "${res.profile.name}".`);
      } else {
        onNotify(`Installed "${planToRun.target.title}" into "${res.profile.name}".`);
      }
    } catch (err) {
      setLastFailedPlan(planToRun);
      onNotify(`Install error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setInstalling(false);
    }
  };

  const formatDownloads = (n: number) => {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return String(n);
  };

  const curseforgeStatus = providerStatuses.find((s) => s.provider === 'curseforge');

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Mods & Modpacks</h1>
          <p className="page-subtitle">
            Browse verified content from official Modrinth and CurseForge APIs with dependency & conflict checks.
          </p>
        </div>

        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={async () => {
              try {
                const imported = await window.ember.profiles.pickImportArchive();
                if (imported) {
                  await onRefreshProfiles();
                  onSelectProfile(imported.id);
                  onNotify(`Imported modpack profile "${imported.name}".`);
                }
              } catch (err) {
                onNotify(err instanceof Error ? err.message : String(err));
              }
            }}
          >
            <Upload size={14} /> Import .mrpack / CurseForge .zip
          </button>
        </div>
      </div>

      {/* Provider Status Strip */}
      <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
        {providerStatuses.map((st) => (
          <div
            key={st.provider}
            className={`badge ${st.available ? 'badge-success' : st.configured ? 'badge-danger' : 'badge-warning'}`}
            style={{ padding: '5px 11px', fontSize: 12 }}
            title={st.message}
          >
            {st.available ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
            <strong style={{ textTransform: 'capitalize' }}>{st.provider}:</strong>
            <span>{st.available ? 'Connected' : st.configured ? 'Unavailable' : 'API Key Required'}</span>
          </div>
        ))}

        {curseforgeStatus && !curseforgeStatus.configured && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onNavigate('settings')}
          >
            <KeyRound size={13} /> Configure CurseForge API Key in Settings
          </button>
        )}
      </div>

      {/* Active Download Progress Banner */}
      {downloadProgress && downloadProgress.status === 'running' && (
        <div className="card-elevated stack" style={{ gap: 8, borderColor: 'var(--accent)' }}>
          <div className="row-between">
            <span style={{ fontSize: 13, fontWeight: 600 }}>
              {downloadProgress.label}: {downloadProgress.stage}
            </span>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => void window.ember.catalog.cancelDownload(downloadProgress.taskId)}
            >
              <XCircle size={13} /> Cancel
            </button>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${downloadProgress.percent}%` }} />
          </div>
        </div>
      )}

      {lastFailedPlan && (
        <div className="banner banner-danger row-between">
          <span>Installation of "{lastFailedPlan.target.title}" did not complete.</span>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => void confirmInstall(lastFailedPlan)}
          >
            <RefreshCw size={13} /> Retry Download
          </button>
        </div>
      )}

      {/* Target Profile + Filters Bar */}
      <div className="card stack" style={{ gap: 12 }}>
        <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div style={{ minWidth: 230, flex: 1 }}>
            <label className="field-label" htmlFor="mods-target-profile">
              Target Profile
            </label>
            <select
              id="mods-target-profile"
              className="select"
              value={targetProfile?.id ?? ''}
              onChange={(e) => onSelectProfile(e.target.value)}
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.minecraftVersion} • {p.loader})
                </option>
              ))}
            </select>
          </div>

          <div style={{ minWidth: 150 }}>
            <label className="field-label" htmlFor="mods-content-type">
              Content Type
            </label>
            <select
              id="mods-content-type"
              className="select"
              value={contentType}
              onChange={(e) => setContentType(e.target.value as ContentType)}
            >
              <option value="mod">Mods</option>
              <option value="modpack">Modpacks</option>
              <option value="resourcepack">Resource Packs</option>
              <option value="shader">Shaders</option>
              <option value="datapack">Datapacks</option>
            </select>
          </div>

          <div style={{ minWidth: 145 }}>
            <label className="field-label" htmlFor="mods-provider">
              Provider
            </label>
            <select
              id="mods-provider"
              className="select"
              value={provider}
              onChange={(e) => setProvider(e.target.value as ContentProviderId | 'all')}
            >
              <option value="all">All Available</option>
              <option value="modrinth">Modrinth</option>
              <option value="curseforge">CurseForge</option>
            </select>
          </div>

          <div style={{ minWidth: 135 }}>
            <label className="field-label" htmlFor="mods-sort">
              Sort By
            </label>
            <select
              id="mods-sort"
              className="select"
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
            >
              <option value="downloads">Most Downloads</option>
              <option value="relevance">Relevance</option>
              <option value="updated">Recently Updated</option>
              <option value="newest">Newest</option>
            </select>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch();
          }}
          className="row"
          style={{ gap: 10, flexWrap: 'wrap' }}
        >
          <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
            <input
              className="input"
              placeholder={`Search ${contentType}s (e.g. Sodium, Fabric API, Simple Voice Chat, Iris)...`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <label className="row" style={{ gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={matchProfile}
              onChange={(e) => setMatchProfile(e.target.checked)}
              style={{ accentColor: 'var(--accent)' }}
            />
            Filter to {targetProfile ? `${targetProfile.minecraftVersion} (${targetProfile.loader})` : 'Profile'}
          </label>

          <button type="submit" className="btn btn-primary" disabled={loading}>
            <Search size={14} /> {loading ? 'Searching...' : 'Search'}
          </button>
        </form>

        {targetProfile?.loader === 'vanilla' && contentType === 'mod' && (
          <div className="banner banner-warning">
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>{targetProfile.name}</strong> is a Vanilla profile and cannot load mods. Select a Fabric, Forge, NeoForge, or Quilt profile above—or browse Resource Packs / Modpacks instead.
            </div>
          </div>
        )}

        {warnings.map((w, i) => (
          <div key={i} className="banner">
            {w}
          </div>
        ))}
        {error && <div className="banner banner-danger">{error}</div>}
      </div>

      {/* Results List */}
      <div className="stack" style={{ gap: 10 }}>
        {results.map((item) => {
          const installed = targetProfile?.installedContent.find(
            (c) => c.provider === item.provider && c.projectId === item.projectId
          );
          const incompatibleVanilla =
            contentType === 'mod' && targetProfile?.loader === 'vanilla';
          const isReviewing = reviewLoadingId === `${item.provider}:${item.projectId}`;

          return (
            <div key={`${item.provider}:${item.projectId}`} className="card row-between" style={{ gap: 14 }}>
              <div className="row" style={{ gap: 13, minWidth: 0, flex: 1, alignItems: 'flex-start' }}>
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 9,
                    background: '#170d0f',
                    border: '1px solid var(--border-color)',
                    overflow: 'hidden',
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {item.iconUrl ? (
                    <img
                      src={item.iconUrl}
                      alt=""
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <Download size={18} color="var(--text-muted)" />
                  )}
                </div>

                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="row" style={{ gap: 7, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 15 }}>{item.title}</strong>
                    <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>by {item.author}</span>
                    <span className="badge" style={{ textTransform: 'capitalize' }}>
                      {item.provider}
                    </span>
                    <span className="badge">{formatDownloads(item.downloads)} downloads</span>
                    {installed && (
                      <span
                        className={`badge ${
                          installed.updateAvailable
                            ? 'badge-accent'
                            : installed.enabled
                              ? 'badge-success'
                              : 'badge-warning'
                        }`}
                      >
                        {installed.updateAvailable
                          ? 'Update Available'
                          : installed.enabled
                            ? 'Installed'
                            : 'Disabled'}
                      </span>
                    )}
                    {incompatibleVanilla && <span className="badge badge-danger">Incompatible (Vanilla)</span>}
                  </div>
                  <div
                    style={{
                      fontSize: 12.5,
                      color: 'var(--text-secondary)',
                      marginTop: 4,
                    }}
                  >
                    {item.description}
                  </div>
                  <div className="row" style={{ marginTop: 6, flexWrap: 'wrap', gap: 5 }}>
                    {item.supportedLoaders.slice(0, 4).map((l) => (
                      <span key={l} className="badge" style={{ textTransform: 'capitalize' }}>
                        {l}
                      </span>
                    ))}
                    {item.categories.slice(0, 3).map((c) => (
                      <span key={c} className="badge">
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="row" style={{ flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void window.ember.system.openExternal(item.websiteUrl)}
                  title="Open project details on provider website"
                >
                  <ExternalLink size={13} /> Details
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={isReviewing || incompatibleVanilla || !targetProfile}
                  onClick={() => void openInstallReview(item)}
                >
                  <Download size={13} />
                  {isReviewing
                    ? 'Checking...'
                    : item.contentType === 'modpack'
                      ? 'Install Pack'
                      : installed
                        ? 'Reinstall / Update'
                        : 'Install'}
                </button>
              </div>
            </div>
          );
        })}

        {!loading && results.length === 0 && !error && (
          <div className="card" style={{ textAlign: 'center', padding: 30, color: 'var(--text-secondary)' }}>
            No matching results found. Try broadening your search or disabling the strict profile version filter.
          </div>
        )}
      </div>

      {reviewPlan && targetProfile && (
        <InstallReviewModal
          plan={reviewPlan}
          profile={targetProfile}
          installing={installing}
          onConfirm={() => void confirmInstall(reviewPlan)}
          onCancel={() => setReviewPlan(null)}
        />
      )}
    </div>
  );
};
