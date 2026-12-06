import type {
  GameEdition,
  SocialChannel,
  SocialChannelMessagesResponse,
  SocialHubState,
  SocialMessage,
  SocialPresenceStatus,
} from '../../shared/types';
import { getEffectiveBackendUrl, getStudioAuthHeaders } from '../storage';

function requireBackendUrl(): string {
  const url = getEffectiveBackendUrl();
  if (!url) {
    throw new Error(
      'No remote Ember Backend URL is configured. Set your Calagopus server URL in Settings to use Ember Social.'
    );
  }
  return url;
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    if (data.error) return data.error;
  } catch {
    // ignore
  }
  return `${fallback} (HTTP ${res.status})`;
}

export async function getSocialState(uuid: string): Promise<SocialHubState> {
  const remoteUrl = getEffectiveBackendUrl();
  if (!remoteUrl) {
    return {
      mode: 'local-dev',
      backendUrl: '',
      connected: false,
      enabled: false,
      globalChatEnabled: false,
      maxGroupMembers: 24,
      statusMessage:
        'Connect your hosted Ember Backend URL in Settings (from your Calagopus egg) to unlock Friends, live game presence, DMs, and Group Chats.',
      onlineCount: 0,
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
      channels: [],
    };
  }

  try {
    const cleanUuid = uuid.replace(/-/g, '').toLowerCase();
    const res = await fetch(
      `${remoteUrl}/api/v1/social/state?uuid=${encodeURIComponent(cleanUuid)}`,
      { headers: { Accept: 'application/json', 'User-Agent': 'EmberClient/0.1.0' } }
    );
    if (res.status === 503) {
      return {
        mode: 'remote',
        backendUrl: remoteUrl,
        connected: true,
        enabled: false,
        globalChatEnabled: false,
        maxGroupMembers: 24,
        statusMessage: 'Social Hub is disabled on this server (set ENABLE_SOCIAL=1 in Calagopus).',
        onlineCount: 0,
        friends: [],
        incomingRequests: [],
        outgoingRequests: [],
        channels: [],
      };
    }
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Failed to load Social state'));
    }
    const data = (await res.json()) as Omit<SocialHubState, 'mode' | 'backendUrl' | 'connected' | 'statusMessage'>;
    return {
      mode: 'remote',
      backendUrl: remoteUrl,
      connected: true,
      enabled: data.enabled ?? true,
      globalChatEnabled: data.globalChatEnabled ?? true,
      maxGroupMembers: data.maxGroupMembers ?? 24,
      statusMessage: `Connected to Ember Social at ${remoteUrl}.`,
      onlineCount: data.onlineCount ?? 0,
      friends: data.friends ?? [],
      incomingRequests: data.incomingRequests ?? [],
      outgoingRequests: data.outgoingRequests ?? [],
      channels: data.channels ?? [],
    };
  } catch (err) {
    return {
      mode: 'remote',
      backendUrl: remoteUrl,
      connected: false,
      enabled: false,
      globalChatEnabled: false,
      maxGroupMembers: 24,
      statusMessage: `Could not reach Ember Social backend (${err instanceof Error ? err.message : 'offline'}).`,
      onlineCount: 0,
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
      channels: [],
    };
  }
}

export async function sendSocialHeartbeat(params: {
  uuid: string;
  username: string;
  status: SocialPresenceStatus;
  activity: string;
  edition?: GameEdition;
  mcVersion?: string;
}): Promise<boolean> {
  const remoteUrl = getEffectiveBackendUrl();
  if (!remoteUrl || !params.uuid) return false;
  try {
    const res = await fetch(`${remoteUrl}/api/v1/social/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendFriendRequest(params: {
  fromUuid: string;
  fromUsername: string;
  targetQuery: string;
}): Promise<{ status: string; message: string }> {
  const remoteUrl = requireBackendUrl();
  const res = await fetch(`${remoteUrl}/api/v1/social/friends/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Could not send friend request'));
  return (await res.json()) as { status: string; message: string };
}

export async function respondFriendRequest(params: {
  uuid: string;
  username: string;
  requestId: string;
  accept: boolean;
}): Promise<{ status: string; message: string }> {
  const remoteUrl = requireBackendUrl();
  const res = await fetch(`${remoteUrl}/api/v1/social/friends/respond`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Could not respond to friend request'));
  return (await res.json()) as { status: string; message: string };
}

export async function removeFriend(myUuid: string, friendUuid: string): Promise<void> {
  const remoteUrl = requireBackendUrl();
  const cleanMe = myUuid.replace(/-/g, '').toLowerCase();
  const cleanFriend = friendUuid.replace(/-/g, '').toLowerCase();
  const res = await fetch(
    `${remoteUrl}/api/v1/social/friends/${encodeURIComponent(cleanFriend)}?uuid=${encodeURIComponent(cleanMe)}`,
    { method: 'DELETE' }
  );
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Could not remove friend'));
}

export async function openDmChannel(params: {
  uuid: string;
  username: string;
  targetUuid: string;
  targetUsername: string;
}): Promise<SocialChannel> {
  const remoteUrl = requireBackendUrl();
  const res = await fetch(`${remoteUrl}/api/v1/social/channels/dm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Could not open direct message'));
  return (await res.json()) as SocialChannel;
}

export async function createGroupChannel(params: {
  uuid: string;
  username: string;
  name: string;
  memberUuids: string[];
}): Promise<SocialChannel> {
  const remoteUrl = requireBackendUrl();
  const res = await fetch(`${remoteUrl}/api/v1/social/channels/group`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Could not create group chat'));
  return (await res.json()) as SocialChannel;
}

export async function updateGroupMember(params: {
  channelId: string;
  uuid: string;
  targetUuid?: string;
  action: 'add' | 'remove' | 'leave';
}): Promise<void> {
  const remoteUrl = requireBackendUrl();
  const res = await fetch(
    `${remoteUrl}/api/v1/social/channels/${encodeURIComponent(params.channelId)}/members`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
      body: JSON.stringify(params),
    }
  );
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Could not update group members'));
}

export async function getChannelMessages(
  channelId: string,
  uuid: string
): Promise<SocialChannelMessagesResponse> {
  const remoteUrl = requireBackendUrl();
  const cleanUuid = uuid.replace(/-/g, '').toLowerCase();
  const res = await fetch(
    `${remoteUrl}/api/v1/social/channels/${encodeURIComponent(channelId)}/messages?uuid=${encodeURIComponent(cleanUuid)}`,
    { headers: { Accept: 'application/json' } }
  );
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Could not load messages'));
  return (await res.json()) as SocialChannelMessagesResponse;
}

export async function sendChannelMessage(params: {
  channelId: string;
  uuid: string;
  username: string;
  content: string;
  attachmentDataUrl?: string | null;
  attachmentName?: string | null;
}): Promise<SocialMessage> {
  const remoteUrl = requireBackendUrl();
  const res = await fetch(
    `${remoteUrl}/api/v1/social/channels/${encodeURIComponent(params.channelId)}/messages`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    }
  );
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Could not send message'));
  return (await res.json()) as SocialMessage;
}

export async function sendTypingIndicator(params: {
  channelId: string;
  uuid: string;
  username: string;
}): Promise<void> {
  const remoteUrl = getEffectiveBackendUrl();
  if (!remoteUrl) return;
  try {
    await fetch(
      `${remoteUrl}/api/v1/social/channels/${encodeURIComponent(params.channelId)}/typing`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      }
    );
  } catch {
    // non-fatal
  }
}

export async function setMessagePinned(params: {
  channelId: string;
  messageId: string;
  uuid: string;
  pinned: boolean;
}): Promise<SocialMessage> {
  const remoteUrl = requireBackendUrl();
  const res = await fetch(
    `${remoteUrl}/api/v1/social/channels/${encodeURIComponent(params.channelId)}/messages/${encodeURIComponent(params.messageId)}/pin`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
      body: JSON.stringify({ uuid: params.uuid, pinned: params.pinned }),
    }
  );
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Could not pin message'));
  return (await res.json()) as SocialMessage;
}

export async function toggleMessageReaction(params: {
  channelId: string;
  messageId: string;
  uuid: string;
  emoji: string;
}): Promise<SocialMessage> {
  const remoteUrl = requireBackendUrl();
  const res = await fetch(
    `${remoteUrl}/api/v1/social/channels/${encodeURIComponent(params.channelId)}/messages/${encodeURIComponent(params.messageId)}/react`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uuid: params.uuid, emoji: params.emoji }),
    }
  );
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Could not toggle reaction'));
  return (await res.json()) as SocialMessage;
}

export async function deleteChannelMessage(params: {
  channelId: string;
  messageId: string;
  uuid: string;
}): Promise<void> {
  const remoteUrl = requireBackendUrl();
  const res = await fetch(
    `${remoteUrl}/api/v1/social/channels/${encodeURIComponent(params.channelId)}/messages/${encodeURIComponent(params.messageId)}`,
    {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
      body: JSON.stringify({ uuid: params.uuid }),
    }
  );
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Could not delete message'));
}
