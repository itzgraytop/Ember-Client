import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Filter,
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

const CONTENT_TABS: Array<{ id: ContentType; label: string }> = [
  { id: 'mod', label: 'Mods' },
  { id: 'modpack', label: 'Modpacks' },
  { id: 'resourcepack', label: 'Resource Packs' },
  { id: 'shader', label: 'Shader Packs' },
  { id: 'datapack', label: 'Datapacks' },
];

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
    <div className="ec-page">
      {/* Header Row */}
      <div className="ec-page-header">
        <div>
          <h1 className="ec-page-title">Mods & Modpacks</h1>
          <p className="ec-page-subtitle">
            Browse verified content from official Modrinth and CurseForge APIs with automatic
            dependency & conflict checks.
          </p>
        </div>

        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {providerStatuses.map((st) => (
            <span
              key={st.provider}
              className={`badge ${st.available ? 'badge-success' : st.configured ? 'badge-danger' : 'badge-warning'}`}
              style={{ padding: '4px 10px', fontSize: 11.5 }}
              title={st.message}
            >
              {st.available ? (
                <CheckCircle2 size={12} aria-hidden="true" />
              ) : (
                <AlertCircle size={12} aria-hidden="true" />
              )}
              <span style={{ textTransform: 'capitalize' }}>{st.provider}</span>
            </span>
          ))}

          <button
            type="button"
            className="ec-btn ec-btn-sm"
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
            <Upload size={14} aria-hidden="true" /> Import .mrpack / .zip
          </button>
        </div>
      </div>

      {/* Horizontal Content Type Tabs + Search Bar */}
      <div className="row-between" style={{ gap: 12, flexWrap: 'wrap' }}>
        <div className="ec-tabs" role="tablist" aria-label="Content type">
          {CONTENT_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={contentType === tab.id}
              className={`ec-tab ${contentType === tab.id ? 'active' : ''}`}
              onClick={() => setContentType(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch();
          }}
          className="row"
          style={{ gap: 8, flex: '1 1 260px', justifyContent: 'flex-end' }}
        >
          <div className="ec-search-wrap" style={{ flex: '1 1 200px', maxWidth: 340 }}>
            <Search size={14} className="ec-search-icon" aria-hidden="true" />
            <input
              className="ec-search-input"
              aria-label={`Search ${contentType}s`}
              placeholder={`Search ${CONTENT_TABS.find((t) => t.id === contentType)?.label.toLowerCase() ?? 'content'}...`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button type="submit" className="ec-btn ec-btn-sm ec-btn-primary" disabled={loading}>
            <Search size={13} aria-hidden="true" />
            {loading ? 'Searching...' : 'Search'}
          </button>
        </form>
      </div>

      {/* Active Download Progress Banner */}
      {downloadProgress && downloadProgress.status === 'running' && (
        <div className="ec-panel stack" style={{ gap: 8, borderColor: 'var(--accent)' }}>
          <div className="row-between">
            <span style={{ fontSize: 13, fontWeight: 600 }}>
              {downloadProgress.label}: {downloadProgress.stage}
            </span>
            <button
              type="button"
              className="ec-btn ec-btn-sm ec-btn-danger"
              onClick={() => void window.ember.catalog.cancelDownload(downloadProgress.taskId)}
            >
              <XCircle size={13} aria-hidden="true" /> Cancel
            </button>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${downloadProgress.percent}%` }} />
          </div>
        </div>
      )}

      {lastFailedPlan && (
        <div className="banner banner-danger row-between">
          <span>Installation of &ldquo;{lastFailedPlan.target.title}&rdquo; did not complete.</span>
          <button
            type="button"
            className="ec-btn ec-btn-sm ec-btn-primary"
            onClick={() => void confirmInstall(lastFailedPlan)}
          >
            <RefreshCw size={13} aria-hidden="true" /> Retry Download
          </button>
        </div>
      )}

      {/* Main 2-Column Workspace: Left Filter Rail + Right Results Feed */}
      <div className="ec-mods-layout">
        {/* Left Filters Rail */}
        <aside className="ec-panel stack" style={{ gap: 14, padding: 15 }} aria-label="Catalog Filters">
          <div className="row" style={{ gap: 7 }}>
            <Filter size={15} color="var(--accent-hover)" aria-hidden="true" />
            <strong style={{ fontSize: 14.5 }}>Filters</strong>
          </div>

          <div>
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

          <div className="row-between" style={{ gap: 8 }}>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 600 }}>Match Profile</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {targetProfile
                  ? `${targetProfile.minecraftVersion} • ${targetProfile.loader}`
                  : 'No profile selected'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={matchProfile}
              aria-label="Filter results to match selected profile version and loader"
              className="ec-switch"
              onClick={() => setMatchProfile((v) => !v)}
            >
              <span className="ec-switch-knob" />
            </button>
          </div>

          <div style={{ height: 1, background: 'var(--ec-border-subtle)' }} />

          <div>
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

          <div>
            <span className="field-label">Provider</span>
            <div className="stack" style={{ gap: 4 }}>
              {(
                [
                  ['all', 'All Available'],
                  ['modrinth', 'Modrinth'],
                  ['curseforge', 'CurseForge'],
                ] as Array<[ContentProviderId | 'all', string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`ec-settings-nav-item ${provider === id ? 'active' : ''}`}
                  onClick={() => setProvider(id)}
                >
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          {curseforgeStatus && !curseforgeStatus.configured && (
            <div className="ec-surface stack" style={{ gap: 8, padding: 11 }}>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                Add a CurseForge API key in Settings to search CurseForge alongside Modrinth.
              </div>
              <button
                type="button"
                className="ec-btn ec-btn-sm"
                onClick={() => onNavigate('settings')}
              >
                <KeyRound size={12} aria-hidden="true" /> Configure Key
              </button>
            </div>
          )}
        </aside>

        {/* Right Results Column */}
        <section className="stack" style={{ gap: 10, minWidth: 0 }} aria-label="Search Results">
          {targetProfile?.loader === 'vanilla' && contentType === 'mod' && (
            <div className="banner banner-warning">
              <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <div>
                <strong>{targetProfile.name}</strong> is a Vanilla profile and cannot load mods.
                Select a Fabric, Forge, NeoForge, or Quilt profile—or browse Resource Packs /
                Modpacks instead.
              </div>
            </div>
          )}

          {warnings.map((w, i) => (
            <div key={i} className="banner">
              {w}
            </div>
          ))}

          {error && (
            <div className="banner banner-danger" role="alert">
              {error}
            </div>
          )}

          {loading ? (
            <div className="ec-panel" style={{ textAlign: 'center', padding: 36, color: 'var(--text-secondary)' }}>
              Searching {provider === 'all' ? 'Modrinth & CurseForge' : provider}...
            </div>
          ) : results.length === 0 && !error ? (
            <div className="ec-panel stack" style={{ alignItems: 'center', padding: 36, gap: 8 }}>
              <strong style={{ fontSize: 15 }}>No matching results found</strong>
              <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                Try broadening your query or turning off Match Profile in the filter rail.
              </span>
            </div>
          ) : (
            results.map((item) => {
              const installed = targetProfile?.installedContent.find(
                (c) => c.provider === item.provider && c.projectId === item.projectId
              );
              const incompatibleVanilla =
                contentType === 'mod' && targetProfile?.loader === 'vanilla';
              const isReviewing = reviewLoadingId === `${item.provider}:${item.projectId}`;

              return (
                <article key={`${item.provider}:${item.projectId}`} className="ec-mod-row">
                  <div className="row" style={{ gap: 14, minWidth: 0, flex: 1, alignItems: 'flex-start' }}>
                    <div
                      style={{
                        width: 50,
                        height: 50,
                        borderRadius: 10,
                        background: '#120c0e',
                        border: '1px solid var(--ec-border-subtle)',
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
                        <Download size={18} color="var(--text-muted)" aria-hidden="true" />
                      )}
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="row" style={{ gap: 7, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 15 }}>{item.title}</strong>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          by {item.author}
                        </span>
                        <span className="badge" style={{ textTransform: 'capitalize' }}>
                          {item.provider}
                        </span>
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
                        {incompatibleVanilla && (
                          <span className="badge badge-danger">Incompatible (Vanilla)</span>
                        )}
                      </div>

                      <div
                        style={{
                          fontSize: 12.5,
                          color: 'var(--text-secondary)',
                          marginTop: 4,
                          lineHeight: 1.4,
                        }}
                      >
                        {item.description}
                      </div>

                      <div className="row" style={{ marginTop: 7, flexWrap: 'wrap', gap: 6 }}>
                        <span className="badge">
                          <Download size={10} aria-hidden="true" /> {formatDownloads(item.downloads)}
                        </span>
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

                  <div className="row" style={{ gap: 8, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="ec-btn ec-btn-sm"
                      onClick={() => void window.ember.system.openExternal(item.websiteUrl)}
                      title="Open project page on provider website"
                    >
                      <ExternalLink size={13} aria-hidden="true" /> Details
                    </button>
                    <button
                      type="button"
                      className="ec-btn ec-btn-sm ec-btn-play"
                      disabled={isReviewing || incompatibleVanilla || !targetProfile}
                      onClick={() => void openInstallReview(item)}
                    >
                      <Download size={13} aria-hidden="true" />
                      {isReviewing
                        ? 'Checking...'
                        : item.contentType === 'modpack'
                          ? 'Install Pack'
                          : installed
                            ? 'Update'
                            : 'Install'}
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </section>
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
