import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Hash,
  ImagePlus,
  LogOut,
  MessageSquare,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Send,
  Smile,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  MinecraftAccount,
  NavSection,
  SocialHubState,
  SocialMessage,
  SocialTypingUser,
} from '../../shared/types';
import { MinecraftAvatar } from '../components/MinecraftAvatar';

interface SocialPageProps {
  activeAccount: MinecraftAccount | null;
  onNavigate: (section: NavSection) => void;
  onNotify: (msg: string) => void;
}

const QUICK_EMOJIS = ['🔥', '❤️', '😂', '👍', '⚔️', '💎', '🎮', '👀', '🏆', '✨'];

function cleanErr(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '').trim();
}

function statusDotColor(status: string | null | undefined): string {
  if (status === 'in-game') return '#22c55e';
  if (status === 'online') return '#38bdf8';
  if (status === 'away') return '#f59e0b';
  return '#71717a';
}

export const SocialPage: React.FC<SocialPageProps> = ({ activeAccount, onNavigate, onNotify }) => {
  const [hub, setHub] = useState<SocialHubState | null>(null);
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SocialMessage[]>([]);
  const [pinnedMessages, setPinnedMessages] = useState<SocialMessage[]>([]);
  const [activeTypers, setActiveTypers] = useState<SocialTypingUser[]>([]);
  const [showPinnedDrawer, setShowPinnedDrawer] = useState(false);

  // Composer state
  const [draft, setDraft] = useState('');
  const [attachmentDataUrl, setAttachmentDataUrl] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [sending, setSending] = useState(false);

  // Friend & group creation state
  const [friendInput, setFriendInput] = useState('');
  const [addingFriend, setAddingFriend] = useState(false);
  const [showGroupCreator, setShowGroupCreator] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [selectedGroupMembers, setSelectedGroupMembers] = useState<string[]>([]);
  const [inviteFriendUuid, setInviteFriendUuid] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const lastTypingSentRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const selectedChannelRef = useRef<string | null>(null);

  const playerUuid = activeAccount?.id ?? '';
  const playerName = activeAccount?.username ?? '';

  selectedChannelRef.current = selectedChannelId;

  const loadHubState = async () => {
    const next = await window.ember.social.getState(playerUuid);
    setHub(next);
    setSelectedChannelId((cur) => {
      if (cur && next.channels.some((c) => c.id === cur)) return cur;
      return next.channels[0]?.id ?? null;
    });
  };

  const loadChannelMessages = async (channelId: string) => {
    if (!channelId) return;
    try {
      const res = await window.ember.social.getMessages(channelId, playerUuid);
      setMessages(res.messages);
      setPinnedMessages(res.pinnedMessages);
      setActiveTypers(res.activeTypers);
    } catch {
      // ignore transient errors
    }
  };

  useEffect(() => {
    void loadHubState();
    const unsub = window.ember.social.onEvent((evt) => {
      if (evt.event === 'social:typing') {
        if (evt.channelId && evt.channelId === selectedChannelRef.current && evt.uuid && evt.uuid !== playerUuid) {
          setActiveTypers((prev) => {
            const now = Date.now();
            const filtered = prev.filter((t) => t.uuid !== evt.uuid && t.expiresAt > now);
            return [
              ...filtered,
              {
                uuid: evt.uuid!,
                username: evt.username || 'Player',
                expiresAt: evt.expiresAt || now + 5000,
              },
            ];
          });
        }
        return;
      }

      void loadHubState();
      if (
        selectedChannelRef.current &&
        (!evt.channelId || evt.channelId === selectedChannelRef.current)
      ) {
        void loadChannelMessages(selectedChannelRef.current);
      }
    });

    const expiryTimer = setInterval(() => {
      const now = Date.now();
      setActiveTypers((prev) => prev.filter((t) => t.expiresAt > now));
    }, 1500);

    return () => {
      unsub();
      clearInterval(expiryTimer);
    };
  }, [playerUuid]);

  useEffect(() => {
    if (selectedChannelId && hub?.connected && hub.enabled) {
      void loadChannelMessages(selectedChannelId);
    } else {
      setMessages([]);
      setPinnedMessages([]);
      setActiveTypers([]);
    }
  }, [selectedChannelId, hub?.connected, hub?.enabled]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedChannelId]);

  const activeChannel = useMemo(
    () => hub?.channels.find((c) => c.id === selectedChannelId) ?? null,
    [hub, selectedChannelId]
  );

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAccount) {
      onNotify('Sign in with your Microsoft account first to add friends.');
      onNavigate('accounts');
      return;
    }
    if (!friendInput.trim()) return;
    setAddingFriend(true);
    try {
      const res = await window.ember.social.sendFriendRequest({
        fromUuid: activeAccount.id,
        fromUsername: activeAccount.username,
        targetQuery: friendInput.trim(),
      });
      setFriendInput('');
      onNotify(res.message);
      await loadHubState();
    } catch (err) {
      onNotify(cleanErr(err));
    } finally {
      setAddingFriend(false);
    }
  };

  const handleOpenDm = async (friendUuid: string, friendUsername: string) => {
    if (!activeAccount) return;
    try {
      const ch = await window.ember.social.openDm({
        uuid: activeAccount.id,
        username: activeAccount.username,
        targetUuid: friendUuid,
        targetUsername: friendUsername,
      });
      await loadHubState();
      setSelectedChannelId(ch.id);
    } catch (err) {
      onNotify(cleanErr(err));
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAccount) return;
    if (!groupName.trim()) {
      onNotify('Enter a name for your group chat.');
      return;
    }
    try {
      const ch = await window.ember.social.createGroup({
        uuid: activeAccount.id,
        username: activeAccount.username,
        name: groupName.trim(),
        memberUuids: selectedGroupMembers,
      });
      setGroupName('');
      setSelectedGroupMembers([]);
      setShowGroupCreator(false);
      await loadHubState();
      setSelectedChannelId(ch.id);
      onNotify(`Created group chat "${ch.name}".`);
    } catch (err) {
      onNotify(cleanErr(err));
    }
  };

  const handlePickAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onNotify('Attachments must be 2 MB or smaller (PNG, JPG, WebP, or GIF).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachmentDataUrl(reader.result);
        setAttachmentName(file.name);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (activeAccount && selectedChannelId && val.trim()) {
      const now = Date.now();
      if (now - lastTypingSentRef.current > 2500) {
        lastTypingSentRef.current = now;
        void window.ember.social.typing({
          channelId: selectedChannelId,
          uuid: activeAccount.id,
          username: activeAccount.username,
        });
      }
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAccount) {
      onNotify('Sign in with your Microsoft account to send messages.');
      onNavigate('accounts');
      return;
    }
    if (!selectedChannelId || (!draft.trim() && !attachmentDataUrl)) return;
    setSending(true);
    try {
      await window.ember.social.sendMessage({
        channelId: selectedChannelId,
        uuid: activeAccount.id,
        username: activeAccount.username,
        content: draft.trim(),
        attachmentDataUrl,
        attachmentName,
      });
      setDraft('');
      setAttachmentDataUrl(null);
      setAttachmentName(null);
      setShowEmojiPicker(false);
      await loadChannelMessages(selectedChannelId);
    } catch (err) {
      onNotify(cleanErr(err));
    } finally {
      setSending(false);
    }
  };

  const friendsNotInGroup = useMemo(() => {
    if (!activeChannel || activeChannel.type !== 'group' || !hub) return [];
    const memberSet = new Set(activeChannel.members.map((m) => m.uuid));
    return hub.friends.filter((f) => !memberSet.has(f.uuid));
  }, [activeChannel, hub]);

  return (
    <div className="stack" style={{ gap: 14, height: 'calc(100vh - 96px)', minHeight: 540 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Ember Social Hub</h1>
          <p className="page-subtitle">
            Real-time friends, live game status, DMs, group chats (up to {hub?.maxGroupMembers ?? 24} players), pinned notes, and media sharing.
          </p>
        </div>

        <div className="row" style={{ gap: 8 }}>
          {hub?.connected && hub.enabled && (
            <span className="badge badge-success" style={{ padding: '5px 10px' }}>
              ● {hub.onlineCount} Online
            </span>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              void loadHubState();
              if (selectedChannelId) void loadChannelMessages(selectedChannelId);
            }}
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {(!hub || !hub.connected || !hub.enabled) && (
        <div className={`banner ${hub?.mode === 'remote' ? 'banner-danger' : 'banner-warning'}`}>
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ flex: 1 }}>
            <strong>{hub?.mode === 'remote' ? 'Social Backend Unavailable:' : 'Local Mode:'}</strong>{' '}
            {hub?.statusMessage ?? 'Connecting to Ember Social backend...'}
          </div>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => onNavigate('settings')}>
            Open Settings
          </button>
        </div>
      )}

      {!activeAccount && (
        <div className="banner banner-warning">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ flex: 1 }}>
            Sign in with your Microsoft Minecraft account to add friends, show your live game status, and chat.
          </div>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => onNavigate('accounts')}>
            Sign In
          </button>
        </div>
      )}

      {hub?.connected && hub.enabled && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '295px 1fr',
            gap: 14,
            flex: 1,
            minHeight: 0,
          }}
        >
          {/* Left Column: Channels + Friends */}
          <div className="card stack" style={{ gap: 12, overflowY: 'auto', minHeight: 0 }}>
            {/* Channels & Group Chats */}
            <div className="stack" style={{ gap: 6 }}>
              <div className="row-between">
                <span className="field-label" style={{ marginBottom: 0 }}>
                  Chats & Groups ({hub.channels.length})
                </span>
                {activeAccount && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setShowGroupCreator((v) => !v)}
                    title="Create Group Chat (up to 24 friends)"
                  >
                    <Plus size={12} /> Group
                  </button>
                )}
              </div>

              {showGroupCreator && (
                <form onSubmit={handleCreateGroup} className="card-elevated stack" style={{ gap: 8 }}>
                  <input
                    className="input"
                    placeholder="Group name (e.g. SMP Squad)..."
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    maxLength={48}
                  />
                  {hub.friends.length > 0 && (
                    <div style={{ maxHeight: 110, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {hub.friends.map((f) => (
                        <label key={f.uuid} className="row" style={{ fontSize: 12, gap: 6, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={selectedGroupMembers.includes(f.uuid)}
                            onChange={(e) =>
                              setSelectedGroupMembers((prev) =>
                                e.target.checked
                                  ? [...prev, f.uuid]
                                  : prev.filter((id) => id !== f.uuid)
                              )
                            }
                            style={{ accentColor: 'var(--accent)' }}
                          />
                          <span>{f.username}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  <div className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                    <button type="button" className="btn btn-sm" onClick={() => setShowGroupCreator(false)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-sm btn-primary">
                      Create
                    </button>
                  </div>
                </form>
              )}

              {hub.channels.map((ch) => {
                const active = ch.id === selectedChannelId;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setSelectedChannelId(ch.id);
                      setShowPinnedDrawer(false);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 9,
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: `1px solid ${active ? 'var(--accent)' : 'var(--border-color)'}`,
                      background: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      color: 'var(--text-primary)',
                      textAlign: 'left',
                      cursor: 'pointer',
                      width: '100%',
                    }}
                  >
                    {ch.type === 'global' ? (
                      <Hash size={15} color="var(--accent-hover)" style={{ flexShrink: 0 }} />
                    ) : ch.type === 'group' ? (
                      <Users size={15} color="var(--accent-hover)" style={{ flexShrink: 0 }} />
                    ) : (
                      <div style={{ position: 'relative', flexShrink: 0 }}>
                        <MinecraftAvatar uuid={ch.peerUuid ?? undefined} username={ch.name} size={24} borderRadius={5} />
                        <span
                          style={{
                            position: 'absolute',
                            right: -2,
                            bottom: -2,
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            background: statusDotColor(ch.peerStatus),
                            border: '1.5px solid var(--bg-elevated)',
                          }}
                        />
                      </div>
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="row-between" style={{ gap: 6 }}>
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {ch.name}
                        </span>
                        {ch.type !== 'dm' && (
                          <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                            {ch.memberCount}
                          </span>
                        )}
                      </div>
                      {ch.lastMessagePreview && (
                        <div
                          style={{
                            fontSize: 11,
                            color: 'var(--text-secondary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {ch.lastMessagePreview}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Add Friend */}
            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: 10 }} className="stack">
              <span className="field-label" style={{ marginBottom: 0 }}>
                Add Friend
              </span>
              <form onSubmit={handleAddFriend} className="row" style={{ gap: 6 }}>
                <input
                  className="input"
                  placeholder="Minecraft username..."
                  value={friendInput}
                  onChange={(e) => setFriendInput(e.target.value)}
                  disabled={!activeAccount || addingFriend}
                />
                <button
                  type="submit"
                  className="btn btn-sm btn-primary"
                  disabled={!activeAccount || addingFriend || !friendInput.trim()}
                  title="Send friend request"
                >
                  <UserPlus size={13} />
                </button>
              </form>
            </div>

            {/* Incoming Friend Requests */}
            {hub.incomingRequests.length > 0 && (
              <div className="stack" style={{ gap: 6 }}>
                <span className="field-label" style={{ marginBottom: 0, color: 'var(--accent-hover)' }}>
                  Friend Requests ({hub.incomingRequests.length})
                </span>
                {hub.incomingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="card-elevated row-between"
                    style={{ padding: '7px 9px', gap: 6 }}
                  >
                    <div className="row" style={{ gap: 7, minWidth: 0 }}>
                      <MinecraftAvatar uuid={req.fromUuid} username={req.fromUsername} size={22} borderRadius={4} />
                      <span style={{ fontSize: 12.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {req.fromUsername}
                      </span>
                    </div>
                    <div className="row" style={{ gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        title="Accept"
                        onClick={async () => {
                          if (!activeAccount) return;
                          const res = await window.ember.social.respondFriendRequest({
                            uuid: activeAccount.id,
                            username: activeAccount.username,
                            requestId: req.id,
                            accept: true,
                          });
                          onNotify(res.message);
                          await loadHubState();
                        }}
                      >
                        <Check size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        title="Decline"
                        onClick={async () => {
                          if (!activeAccount) return;
                          const res = await window.ember.social.respondFriendRequest({
                            uuid: activeAccount.id,
                            username: activeAccount.username,
                            requestId: req.id,
                            accept: false,
                          });
                          onNotify(res.message);
                          await loadHubState();
                        }}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Friends List */}
            <div className="stack" style={{ gap: 6 }}>
              <span className="field-label" style={{ marginBottom: 0 }}>
                Friends ({hub.friends.length})
              </span>
              {hub.friends.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  No friends added yet. Search a Minecraft username above to connect!
                </div>
              ) : (
                hub.friends.map((f) => (
                  <div
                    key={f.uuid}
                    className="card-elevated row-between"
                    style={{ padding: '7px 9px', gap: 8 }}
                  >
                    <div className="row" style={{ gap: 8, minWidth: 0, flex: 1 }}>
                      <div style={{ position: 'relative', flexShrink: 0 }}>
                        <MinecraftAvatar uuid={f.uuid} username={f.username} size={26} borderRadius={5} />
                        <span
                          style={{
                            position: 'absolute',
                            right: -2,
                            bottom: -2,
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            background: statusDotColor(f.status),
                            border: '1.5px solid var(--bg-elevated)',
                          }}
                        />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {f.username}
                        </div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {f.status === 'offline' ? 'Offline' : f.activity || 'Online'}
                        </div>
                      </div>
                    </div>
                    <div className="row" style={{ gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title={`Message ${f.username}`}
                        onClick={() => void handleOpenDm(f.uuid, f.username)}
                      >
                        <MessageSquare size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        title={`Remove ${f.username}`}
                        onClick={async () => {
                          if (!activeAccount || !confirm(`Remove ${f.username} from your friends?`)) return;
                          await window.ember.social.removeFriend(activeAccount.id, f.uuid);
                          await loadHubState();
                        }}
                      >
                        <UserMinus size={12} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Right Column: Active Chat Window */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, padding: 0, overflow: 'hidden' }}>
            {activeChannel ? (
              <>
                {/* Channel Header */}
                <div
                  className="row-between"
                  style={{
                    padding: '12px 16px',
                    borderBottom: '1px solid var(--border-color)',
                    background: 'var(--bg-elevated)',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div className="row" style={{ gap: 9 }}>
                    {activeChannel.type === 'global' ? (
                      <Hash size={17} color="var(--accent-hover)" />
                    ) : activeChannel.type === 'group' ? (
                      <Users size={17} color="var(--accent-hover)" />
                    ) : (
                      <MinecraftAvatar
                        uuid={activeChannel.peerUuid ?? undefined}
                        username={activeChannel.name}
                        size={26}
                        borderRadius={5}
                      />
                    )}
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14.5 }}>{activeChannel.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                        {activeChannel.type === 'global'
                          ? `${activeChannel.memberCount} players online on this server`
                          : activeChannel.type === 'group'
                            ? `${activeChannel.memberCount} / ${hub.maxGroupMembers} members`
                            : activeChannel.peerStatus === 'offline'
                              ? 'Direct Message • Offline'
                              : `Direct Message • ${activeChannel.peerStatus ?? 'Online'}`}
                      </div>
                    </div>
                  </div>

                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    {activeChannel.type === 'group' && friendsNotInGroup.length > 0 && activeAccount && (
                      <div className="row" style={{ gap: 4 }}>
                        <select
                          className="select"
                          style={{ padding: '4px 8px', fontSize: 12, width: 135 }}
                          value={inviteFriendUuid}
                          onChange={(e) => setInviteFriendUuid(e.target.value)}
                        >
                          <option value="">Invite friend...</option>
                          {friendsNotInGroup.map((f) => (
                            <option key={f.uuid} value={f.uuid}>
                              {f.username}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={!inviteFriendUuid}
                          onClick={async () => {
                            if (!inviteFriendUuid || !activeAccount) return;
                            try {
                              await window.ember.social.updateGroupMember({
                                channelId: activeChannel.id,
                                uuid: activeAccount.id,
                                targetUuid: inviteFriendUuid,
                                action: 'add',
                              });
                              setInviteFriendUuid('');
                              await loadHubState();
                              onNotify('Added friend to group chat.');
                            } catch (err) {
                              onNotify(cleanErr(err));
                            }
                          }}
                        >
                          <UserPlus size={12} />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      className={`btn btn-sm ${showPinnedDrawer ? 'btn-primary' : ''}`}
                      onClick={() => setShowPinnedDrawer((v) => !v)}
                    >
                      <Pin size={12} /> Pinned ({pinnedMessages.length})
                    </button>

                    {activeChannel.type === 'group' && activeAccount && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        title="Leave group chat"
                        onClick={async () => {
                          if (!confirm(`Leave group "${activeChannel.name}"?`)) return;
                          await window.ember.social.updateGroupMember({
                            channelId: activeChannel.id,
                            uuid: activeAccount.id,
                            action: 'leave',
                          });
                          setSelectedChannelId(null);
                          await loadHubState();
                        }}
                      >
                        <LogOut size={12} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Pinned Messages Drawer */}
                {showPinnedDrawer && (
                  <div
                    style={{
                      padding: '10px 16px',
                      borderBottom: '1px solid var(--border-color)',
                      background: 'rgba(220, 38, 38, 0.08)',
                      maxHeight: 165,
                      overflowY: 'auto',
                    }}
                    className="stack"
                  >
                    <div className="row-between">
                      <strong style={{ fontSize: 12 }}>Pinned Messages (Coordinates, Server IPs & Notes)</strong>
                      <button type="button" className="btn btn-sm" onClick={() => setShowPinnedDrawer(false)}>
                        <X size={12} />
                      </button>
                    </div>
                    {pinnedMessages.length === 0 ? (
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        No pinned messages yet. Click the pin icon on any message to save it here.
                      </div>
                    ) : (
                      pinnedMessages.map((pm) => (
                        <div key={pm.id} className="row-between card-elevated" style={{ padding: '6px 10px', fontSize: 12 }}>
                          <div style={{ minWidth: 0 }}>
                            <strong>{pm.authorUsername}:</strong> {pm.content || '[Image]'}
                          </div>
                          {activeAccount && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              title="Unpin"
                              onClick={async () => {
                                await window.ember.social.pinMessage({
                                  channelId: activeChannel.id,
                                  messageId: pm.id,
                                  uuid: activeAccount.id,
                                  pinned: false,
                                });
                                await loadChannelMessages(activeChannel.id);
                              }}
                            >
                              <PinOff size={11} />
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* Messages Feed */}
                <div
                  style={{
                    flex: 1,
                    overflowY: 'auto',
                    padding: '14px 16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  {messages.length === 0 && (
                    <div style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: 13, marginTop: 40 }}>
                      No messages yet. Say hello!
                    </div>
                  )}

                  {messages.map((msg) => {
                    const isMine = msg.authorUuid === playerUuid;
                    const reactionEntries = Object.entries(msg.reactions || {});
                    return (
                      <div
                        key={msg.id}
                        style={{
                          display: 'flex',
                          gap: 10,
                          alignItems: 'flex-start',
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: msg.pinned ? 'rgba(220, 38, 38, 0.08)' : 'var(--bg-elevated)',
                          border: `1px solid ${msg.pinned ? 'var(--accent)' : 'var(--border-color)'}`,
                        }}
                      >
                        <MinecraftAvatar
                          uuid={msg.authorUuid !== '00000000000000000000000000000000' ? msg.authorUuid : undefined}
                          username={msg.authorUsername}
                          size={30}
                          borderRadius={6}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="row-between" style={{ gap: 8 }}>
                            <div className="row" style={{ gap: 7 }}>
                              <strong style={{ fontSize: 13 }}>{msg.authorUsername}</strong>
                              <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                                {new Date(msg.createdAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                              {msg.pinned && (
                                <span className="badge badge-accent" style={{ fontSize: 10, padding: '1px 6px' }}>
                                  Pinned
                                </span>
                              )}
                            </div>

                            {activeAccount && (
                              <div className="row" style={{ gap: 4 }}>
                                {['🔥', '👍', '😂'].map((em) => (
                                  <button
                                    key={em}
                                    type="button"
                                    className="btn btn-sm"
                                    style={{ padding: '1px 5px', fontSize: 11 }}
                                    onClick={async () => {
                                      await window.ember.social.reactMessage({
                                        channelId: activeChannel.id,
                                        messageId: msg.id,
                                        uuid: activeAccount.id,
                                        emoji: em,
                                      });
                                      await loadChannelMessages(activeChannel.id);
                                    }}
                                  >
                                    {em}
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ padding: '2px 5px' }}
                                  title={msg.pinned ? 'Unpin message' : 'Pin message'}
                                  onClick={async () => {
                                    await window.ember.social.pinMessage({
                                      channelId: activeChannel.id,
                                      messageId: msg.id,
                                      uuid: activeAccount.id,
                                      pinned: !msg.pinned,
                                    });
                                    await loadChannelMessages(activeChannel.id);
                                  }}
                                >
                                  {msg.pinned ? <PinOff size={11} /> : <Pin size={11} />}
                                </button>
                                {isMine && (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-danger"
                                    style={{ padding: '2px 5px' }}
                                    title="Delete message"
                                    onClick={async () => {
                                      await window.ember.social.deleteMessage({
                                        channelId: activeChannel.id,
                                        messageId: msg.id,
                                        uuid: activeAccount.id,
                                      });
                                      await loadChannelMessages(activeChannel.id);
                                    }}
                                  >
                                    <Trash2 size={11} />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {msg.content && (
                            <div
                              style={{
                                fontSize: 13,
                                marginTop: 4,
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word',
                              }}
                            >
                              {msg.content}
                            </div>
                          )}

                          {msg.attachmentDataUrl && (
                            <div style={{ marginTop: 7 }}>
                              <img
                                src={msg.attachmentDataUrl}
                                alt={msg.attachmentName || 'Attachment'}
                                style={{
                                  maxWidth: 320,
                                  maxHeight: 240,
                                  borderRadius: 8,
                                  border: '1px solid var(--border-color)',
                                  display: 'block',
                                }}
                              />
                            </div>
                          )}

                          {reactionEntries.length > 0 && (
                            <div className="row" style={{ gap: 5, marginTop: 6, flexWrap: 'wrap' }}>
                              {reactionEntries.map(([emoji, uuids]) => {
                                const reacted = uuids.includes(playerUuid);
                                return (
                                  <button
                                    key={emoji}
                                    type="button"
                                    className="btn btn-sm"
                                    style={{
                                      padding: '2px 7px',
                                      fontSize: 11.5,
                                      borderColor: reacted ? 'var(--accent)' : 'var(--border-color)',
                                      background: reacted ? 'var(--accent-soft)' : 'transparent',
                                    }}
                                    onClick={async () => {
                                      if (!activeAccount) return;
                                      await window.ember.social.reactMessage({
                                        channelId: activeChannel.id,
                                        messageId: msg.id,
                                        uuid: activeAccount.id,
                                        emoji,
                                      });
                                      await loadChannelMessages(activeChannel.id);
                                    }}
                                  >
                                    {emoji} {uuids.length}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>

                {/* Typing Indicator */}
                {activeTypers.length > 0 && (
                  <div style={{ padding: '4px 16px', fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    {activeTypers.map((t) => t.username).join(', ')}{' '}
                    {activeTypers.length === 1 ? 'is' : 'are'} typing...
                  </div>
                )}

                {/* Attachment Preview + Emoji Picker */}
                {attachmentDataUrl && (
                  <div
                    className="row-between"
                    style={{
                      padding: '8px 16px',
                      borderTop: '1px solid var(--border-color)',
                      background: 'var(--bg-elevated)',
                    }}
                  >
                    <div className="row" style={{ gap: 8 }}>
                      <img
                        src={attachmentDataUrl}
                        alt="Preview"
                        style={{ width: 38, height: 38, objectFit: 'cover', borderRadius: 6 }}
                      />
                      <span style={{ fontSize: 12 }}>{attachmentName || 'Image attachment'}</span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setAttachmentDataUrl(null);
                        setAttachmentName(null);
                      }}
                    >
                      <X size={12} /> Remove
                    </button>
                  </div>
                )}

                {showEmojiPicker && (
                  <div
                    className="row"
                    style={{
                      padding: '6px 16px',
                      gap: 6,
                      borderTop: '1px solid var(--border-color)',
                      background: 'var(--bg-elevated)',
                      flexWrap: 'wrap',
                    }}
                  >
                    {QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        className="btn btn-sm"
                        style={{ fontSize: 15, padding: '3px 7px' }}
                        onClick={() => setDraft((d) => `${d}${em}`)}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}

                {/* Composer */}
                <form
                  onSubmit={handleSendMessage}
                  className="row"
                  style={{
                    padding: '10px 14px',
                    gap: 8,
                    borderTop: '1px solid var(--border-color)',
                    background: 'var(--bg-elevated)',
                  }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    style={{ display: 'none' }}
                    onChange={handlePickAttachment}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!activeAccount}
                    title="Attach image or GIF (max 2 MB)"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImagePlus size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!activeAccount}
                    title="Insert emoji"
                    onClick={() => setShowEmojiPicker((v) => !v)}
                  >
                    <Smile size={15} />
                  </button>
                  <input
                    className="input"
                    placeholder={
                      activeAccount
                        ? `Message ${activeChannel.name}...`
                        : 'Sign in with Microsoft to chat...'
                    }
                    value={draft}
                    onChange={(e) => handleDraftChange(e.target.value)}
                    disabled={!activeAccount || sending}
                    maxLength={2000}
                  />
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={!activeAccount || sending || (!draft.trim() && !attachmentDataUrl)}
                  >
                    <Send size={14} /> Send
                  </button>
                </form>
              </>
            ) : (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
                Select a chat or add a friend on the left to start messaging.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
