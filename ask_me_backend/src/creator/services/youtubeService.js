const { OAuth2Client } = require("google-auth-library");
const models = require("../../models");
const CreatorYouTubeConnection = models.CreatorYouTubeConnection;
const CreatorSocialLink = models.CreatorSocialLink;
const {
  encryptToken,
  decryptToken,
  createSignedOAuthState,
  verifySignedOAuthState,
} = require("../../utils/oauthCrypto");

const YOUTUBE_READONLY_SCOPE = "https://www.googleapis.com/auth/youtube.readonly";

const getYoutubeRedirectUri = () => {
  if (process.env.YOUTUBE_REDIRECT_URI) {
    return process.env.YOUTUBE_REDIRECT_URI.trim();
  }
  const port = process.env.PORT || 5003;
  return `http://localhost:${port}/api/creators/youtube/callback`;
};

const getOAuth2Client = (redirectUri = getYoutubeRedirectUri()) => {
  const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) {
    const err = new Error("Google OAuth credentials are not configured on the server.");
    err.statusCode = 500;
    throw err;
  }
  return new OAuth2Client(clientId, clientSecret, redirectUri);
};

/**
 * Strip sensitive encrypted tokens and return safe public YouTube connection metadata.
 */
const formatPublicConnection = (record, extras = {}) => {
  if (!record) {
    return {
      isConnected: false,
      hasPendingSelection: false,
      hasNoChannel: false,
      permissionRequired: true,
      statusReason: extras.statusReason || null,
      message: extras.message || null,
      channel: null,
      availableChannels: [],
    };
  }

  const plain = typeof record.toJSON === "function" ? record.toJSON() : record;
  const hasChannelList = Array.isArray(plain.available_channels_json);
  const availableChannels = hasChannelList ? plain.available_channels_json : [];

  const hasChannel = Boolean(plain.is_connected && plain.channel_id);
  const hasPendingSelection = !plain.is_connected && availableChannels.length > 1;
  const hasNoChannel = !plain.is_connected && hasChannelList && availableChannels.length === 0 && Boolean(plain.encrypted_access_token);
  const permissionRequired = !hasChannel && !hasPendingSelection && !plain.encrypted_access_token;

  return {
    isConnected: hasChannel,
    hasPendingSelection,
    hasNoChannel,
    permissionRequired,
    statusReason: extras.statusReason || null,
    message: extras.message || null,
    channel: hasChannel
      ? {
          channelId: plain.channel_id,
          channelName: plain.channel_name || "",
          youtubeHandle: plain.youtube_handle || "",
          channelUrl: plain.channel_url || "",
          thumbnailUrl: plain.thumbnail_url || "",
          description: plain.description || "",
          subscriberCount: Number(plain.subscriber_count || 0),
          videoCount: Number(plain.video_count || 0),
          uploadsPlaylistId: plain.uploads_playlist_id || "",
        }
      : null,
    availableChannels: availableChannels.map((ch) => ({
      channelId: ch.channelId,
      channelName: ch.channelName,
      youtubeHandle: ch.youtubeHandle,
      channelUrl: ch.channelUrl,
      thumbnailUrl: ch.thumbnailUrl,
      subscriberCount: Number(ch.subscriberCount || 0),
      videoCount: Number(ch.videoCount || 0),
    })),
  };
};

/**
 * Sync selected YouTube channel URL into creator_social_links (reusing existing storage).
 */
const syncYoutubeSocialLink = async (creatorId, channelUrl) => {
  if (!creatorId || !channelUrl || !CreatorSocialLink) return;
  try {
    const [linkRec, created] = await CreatorSocialLink.findOrCreate({
      where: { creator_id: creatorId, platform: "youtube" },
      defaults: { creator_id: creatorId, platform: "youtube", profile_url: channelUrl },
    });
    if (!created && linkRec) {
      await linkRec.update({ profile_url: channelUrl });
    }
  } catch (err) {
    console.warn("[YouTube Service] Social link sync notice:", err.message);
  }
};

/**
 * Call YouTube Data API v3 channels.list (mine=true) using an authorized access token.
 */
const fetchYoutubeChannelsFromApi = async (accessToken) => {
  if (!accessToken) {
    const err = new Error("Missing YouTube OAuth access token.");
    err.statusCode = 401;
    throw err;
  }

  const url =
    "https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails,statistics&mine=true";
  const ytRes = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
  });

  if (!ytRes.ok) {
    const errPayload = await ytRes.json().catch(() => ({}));
    const reasonCode = errPayload?.error?.errors?.[0]?.reason || "";
    const msg =
      errPayload?.error?.message || `YouTube API returned status ${ytRes.status}`;
    const err = new Error(msg);
    err.statusCode = ytRes.status === 401 ? 401 : ytRes.status === 403 ? 403 : 502;
    err.reasonCode = reasonCode;
    throw err;
  }

  const ytData = await ytRes.json();
  const items = Array.isArray(ytData.items) ? ytData.items : [];

  return items.map((item) => {
    const snippet = item.snippet || {};
    const stats = item.statistics || {};
    const relatedPlaylists = item.contentDetails?.relatedPlaylists || {};
    const rawCustomUrl = (snippet.customUrl || "").trim();
    const youtubeHandle = rawCustomUrl
      ? rawCustomUrl.startsWith("@")
        ? rawCustomUrl
        : `@${rawCustomUrl}`
      : "";
    const channelUrl = youtubeHandle
      ? `https://www.youtube.com/${youtubeHandle}`
      : `https://www.youtube.com/channel/${item.id}`;
    const thumbnailUrl =
      snippet.thumbnails?.high?.url ||
      snippet.thumbnails?.medium?.url ||
      snippet.thumbnails?.default?.url ||
      "";

    return {
      channelId: item.id,
      channelName: snippet.title || "",
      youtubeHandle,
      channelUrl,
      thumbnailUrl,
      description: snippet.description || "",
      subscriberCount: parseInt(stats.subscriberCount || "0", 10) || 0,
      videoCount: parseInt(stats.videoCount || "0", 10) || 0,
      uploadsPlaylistId: relatedPlaylists.uploads || "",
    };
  });
};

/**
 * Refresh YouTube access token if expired (handling refresh token rotation safely).
 */
const refreshYoutubeAccessTokenIfNeeded = async (connection) => {
  if (!connection || !connection.encrypted_access_token) return null;

  const expiresAt = connection.token_expires_at
    ? new Date(connection.token_expires_at).getTime()
    : 0;
  const needsRefresh = !expiresAt || Date.now() >= expiresAt - 60 * 1000;

  if (!needsRefresh) {
    return decryptToken(connection.encrypted_access_token);
  }

  if (!connection.encrypted_refresh_token) {
    return decryptToken(connection.encrypted_access_token);
  }

  const refreshToken = decryptToken(connection.encrypted_refresh_token);
  if (!refreshToken) return null;

  const oauth2Client = getOAuth2Client();
  oauth2Client.setCredentials({ refresh_token: refreshToken });

  const { credentials } = await oauth2Client.refreshAccessToken();
  const newAccessToken = credentials?.access_token;
  const newRefreshToken = credentials?.refresh_token; // Present only if Google rotates it
  const newExpiry = credentials?.expiry_date
    ? new Date(credentials.expiry_date)
    : new Date(Date.now() + 3600 * 1000);

  const updates = {
    token_expires_at: newExpiry,
  };
  if (newAccessToken) {
    updates.encrypted_access_token = encryptToken(newAccessToken);
  }
  if (newRefreshToken) {
    updates.encrypted_refresh_token = encryptToken(newRefreshToken);
  }

  await connection.update(updates);
  return newAccessToken || decryptToken(connection.encrypted_access_token);
};

/**
 * 1. Generate YouTube OAuth 2.0 Authorization URL for authenticated creator.
 */
const getYoutubeAuthUrlService = async (creatorId, { forceConsent = false } = {}) => {
  if (!creatorId) {
    const err = new Error("Creator authentication required.");
    err.statusCode = 401;
    throw err;
  }

  // If already connected and not explicitly changing channel, reuse valid connection
  if (!forceConsent && CreatorYouTubeConnection) {
    const existing = await CreatorYouTubeConnection.findOne({
      where: { creator_id: creatorId },
    });
    if (existing && existing.is_connected && existing.channel_id && existing.encrypted_access_token) {
      try {
        await refreshYoutubeAccessTokenIfNeeded(existing);
        return {
          alreadyConnected: true,
          authUrl: null,
          connection: formatPublicConnection(existing),
        };
      } catch (refreshErr) {
        // Token revoked or invalid -> proceed to generate fresh auth URL
        console.warn("[YouTube Service] Stored token invalid, regenerating auth URL.");
      }
    }
  }

  const oauth2Client = getOAuth2Client();
  const state = createSignedOAuthState({
    creatorId,
    action: forceConsent ? "change" : "connect",
  });

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: "offline",
    scope: [YOUTUBE_READONLY_SCOPE],
    include_granted_scopes: true,
    prompt: "consent",
    state,
  });

  return {
    alreadyConnected: false,
    authUrl,
    connection: null,
  };
};

/**
 * Shared helper to persist encrypted tokens + fetched YouTube channels for a creator.
 */
const persistYoutubeTokensAndChannels = async ({ creatorId, googleSub = null, tokens, channels }) => {
  const encryptedAccess = encryptToken(tokens.access_token);
  const encryptedRefresh = tokens.refresh_token ? encryptToken(tokens.refresh_token) : null;
  const expiresAt = tokens.expiry_date
    ? new Date(tokens.expiry_date)
    : new Date(Date.now() + 3600 * 1000);

  const [connection] = await CreatorYouTubeConnection.findOrCreate({
    where: { creator_id: creatorId },
    defaults: {
      creator_id: creatorId,
      is_connected: false,
    },
  });

  const basePayload = {
    google_sub: googleSub || connection.google_sub,
    encrypted_access_token: encryptedAccess,
    encrypted_refresh_token: encryptedRefresh || connection.encrypted_refresh_token,
    token_expires_at: expiresAt,
    available_channels_json: channels,
  };

  if (channels.length === 0) {
    await connection.update({
      ...basePayload,
      channel_id: null,
      channel_name: null,
      youtube_handle: null,
      channel_url: null,
      thumbnail_url: null,
      description: null,
      subscriber_count: 0,
      video_count: 0,
      uploads_playlist_id: null,
      is_connected: false,
    });
    return { status: "no_channel", creatorId, connection };
  }

  if (channels.length === 1) {
    const ch = channels[0];
    await connection.update({
      ...basePayload,
      channel_id: ch.channelId,
      channel_name: ch.channelName,
      youtube_handle: ch.youtubeHandle,
      channel_url: ch.channelUrl,
      thumbnail_url: ch.thumbnailUrl,
      description: ch.description,
      subscriber_count: ch.subscriberCount,
      video_count: ch.videoCount,
      uploads_playlist_id: ch.uploadsPlaylistId,
      is_connected: true,
    });
    await syncYoutubeSocialLink(creatorId, ch.channelUrl);
    return { status: "connected", creatorId, channel: ch, connection };
  }

  await connection.update({
    ...basePayload,
    is_connected: false,
  });
  return { status: "select_channel", creatorId, channelsCount: channels.length, connection };
};

/**
 * Automatically fetch & store YouTube channel right after Creator Google Login.
 * Gracefully handles missing YouTube scope, no channels, multi-channel, or API/quota errors without blocking login.
 */
const syncYoutubeFromGoogleLoginService = async ({ creatorId, googleSub = null, tokens }) => {
  if (!creatorId || !tokens || !tokens.access_token) {
    return formatPublicConnection(null, {
      statusReason: "permission_missing",
      message: "Connect your YouTube channel to auto-populate your link.",
    });
  }

  // If Google returned granted scopes string and youtube.readonly was NOT granted (granular consent skipped)
  if (tokens.scope && typeof tokens.scope === "string" && !tokens.scope.includes("youtube")) {
    const existing = await CreatorYouTubeConnection.findOne({ where: { creator_id: creatorId } });
    return formatPublicConnection(existing, {
      statusReason: "permission_missing",
      message: "YouTube read-only permission was not granted during Google Login. Click Connect YouTube Channel to authorize.",
    });
  }

  try {
    const channels = await fetchYoutubeChannelsFromApi(tokens.access_token);
    const result = await persistYoutubeTokensAndChannels({
      creatorId,
      googleSub,
      tokens,
      channels,
    });
    return formatPublicConnection(result.connection, {
      statusReason: result.status,
      message:
        result.status === "no_channel"
          ? "No YouTube channel was found for this Google account."
          : result.status === "select_channel"
          ? "Multiple YouTube channels found. Please select one."
          : null,
    });
  } catch (err) {
    console.warn("[YouTube Auto-Fetch Note]:", err.message);
    const existing = await CreatorYouTubeConnection.findOne({ where: { creator_id: creatorId } });
    const isPermErr = err.statusCode === 401 || err.statusCode === 403 || err.reasonCode === "insufficientPermissions";
    const isQuotaErr = err.reasonCode === "quotaExceeded" || err.reasonCode === "dailyLimitExceeded";
    return formatPublicConnection(existing, {
      statusReason: isPermErr ? "permission_missing" : isQuotaErr ? "quota_exceeded" : "api_error",
      message: isPermErr
        ? "YouTube permission is required to auto-fetch your channel."
        : isQuotaErr
        ? "YouTube API quota limit reached temporarily. You can connect later or enter your channel URL manually."
        : "Unable to fetch YouTube channel automatically. You can connect manually below.",
    });
  }
};

/**
 * 2. Handle OAuth callback: validate state, exchange code, fetch channels, encrypt & persist.
 */
const handleYoutubeCallbackService = async ({ code, state, error }) => {
  const verifiedState = verifySignedOAuthState(state, { consumeNonce: true });
  const creatorId = verifiedState.creatorId;

  if (error) {
    return {
      status: error === "access_denied" ? "denied" : "error",
      reason: error,
      creatorId,
    };
  }

  if (!code) {
    const err = new Error("Authorization code is missing.");
    err.statusCode = 400;
    throw err;
  }

  const oauth2Client = getOAuth2Client();
  const { tokens } = await oauth2Client.getToken(code);

  if (!tokens || !tokens.access_token) {
    const err = new Error("Failed to obtain YouTube access token from Google.");
    err.statusCode = 400;
    throw err;
  }

  const channels = await fetchYoutubeChannelsFromApi(tokens.access_token);

  let googleSub = null;
  if (tokens.id_token) {
    try {
      const ticket = await oauth2Client.verifyIdToken({
        idToken: tokens.id_token,
        audience: (process.env.GOOGLE_CLIENT_ID || "").trim(),
      });
      googleSub = ticket.getPayload()?.sub || null;
    } catch {
      // Optional id_token when youtube-only scope is requested
    }
  }

  return await persistYoutubeTokensAndChannels({
    creatorId,
    googleSub,
    tokens,
    channels,
  });
};

/**
 * 3. Get YouTube Connection Status for authenticated creator (never exposes tokens).
 * Auto-refreshes expired tokens and auto-fetches channel if valid tokens exist without channel data.
 */
const getYoutubeStatusService = async (creatorId) => {
  if (!creatorId) {
    const err = new Error("Creator authentication required.");
    err.statusCode = 401;
    throw err;
  }

  const connection = await CreatorYouTubeConnection.findOne({
    where: { creator_id: creatorId },
  });

  if (!connection) {
    return formatPublicConnection(null);
  }

  if (connection.encrypted_access_token) {
    try {
      const activeAccessToken = await refreshYoutubeAccessTokenIfNeeded(connection);

      // For existing creators who granted permission previously or weren't fetched yet
      if (
        activeAccessToken &&
        !connection.is_connected &&
        (!Array.isArray(connection.available_channels_json) || connection.available_channels_json.length === 0)
      ) {
        try {
          const channels = await fetchYoutubeChannelsFromApi(activeAccessToken);
          const synced = await persistYoutubeTokensAndChannels({
            creatorId,
            googleSub: connection.google_sub,
            tokens: {
              access_token: activeAccessToken,
              expiry_date: connection.token_expires_at
                ? new Date(connection.token_expires_at).getTime()
                : Date.now() + 3600 * 1000,
            },
            channels,
          });
          return formatPublicConnection(synced.connection, {
            statusReason: synced.status,
            message:
              synced.status === "no_channel"
                ? "No YouTube channel was found for this Google account."
                : null,
          });
        } catch (fetchErr) {
          if (fetchErr.statusCode === 401 || fetchErr.statusCode === 403) {
            return formatPublicConnection(connection, {
              statusReason: "permission_missing",
              message: "YouTube permission is missing or revoked. Please click Connect YouTube Channel to authorize.",
            });
          }
          console.warn("[YouTube Service] Auto-fetch on status notice:", fetchErr.message);
        }
      }
    } catch (refreshErr) {
      const errMsg = String(refreshErr.message || "").toLowerCase();
      console.warn("[YouTube Service] Token refresh notice:", refreshErr.message);
      if (errMsg.includes("invalid_grant") || errMsg.includes("revoked") || errMsg.includes("token")) {
        await connection.update({
          is_connected: false,
          encrypted_access_token: null,
          encrypted_refresh_token: null,
          token_expires_at: null,
        });
        return formatPublicConnection(connection, {
          statusReason: "permission_revoked",
          message: "YouTube permission expired or was revoked. Please reconnect your YouTube channel.",
        });
      }
    }
  }

  return formatPublicConnection(connection);
};

/**
 * 4. Select one YouTube channel when multiple channels were returned by Google.
 */
const selectYoutubeChannelService = async (creatorId, channelId) => {
  if (!creatorId) {
    const err = new Error("Creator authentication required.");
    err.statusCode = 401;
    throw err;
  }
  if (!channelId) {
    const err = new Error("Channel ID is required.");
    err.statusCode = 400;
    throw err;
  }

  const connection = await CreatorYouTubeConnection.findOne({
    where: { creator_id: creatorId },
  });

  if (!connection) {
    const err = new Error("No YouTube authorization found for this creator.");
    err.statusCode = 404;
    throw err;
  }

  const available = Array.isArray(connection.available_channels_json)
    ? connection.available_channels_json
    : [];
  const chosen = available.find((ch) => String(ch.channelId) === String(channelId));

  if (!chosen) {
    const err = new Error("Selected YouTube channel is not accessible for your authorized Google account.");
    err.statusCode = 403;
    throw err;
  }

  await connection.update({
    channel_id: chosen.channelId,
    channel_name: chosen.channelName,
    youtube_handle: chosen.youtubeHandle,
    channel_url: chosen.channelUrl,
    thumbnail_url: chosen.thumbnailUrl,
    description: chosen.description,
    subscriber_count: chosen.subscriberCount,
    video_count: chosen.videoCount,
    uploads_playlist_id: chosen.uploadsPlaylistId,
    is_connected: true,
  });

  await syncYoutubeSocialLink(creatorId, chosen.channelUrl);
  return formatPublicConnection(connection);
};

/**
 * 5. Disconnect YouTube channel & revoke/clear stored credentials securely.
 */
const disconnectYoutubeService = async (creatorId) => {
  if (!creatorId) {
    const err = new Error("Creator authentication required.");
    err.statusCode = 401;
    throw err;
  }

  const connection = await CreatorYouTubeConnection.findOne({
    where: { creator_id: creatorId },
  });

  if (connection) {
    // Best-effort OAuth revocation at Google
    const tokenToRevoke =
      decryptToken(connection.encrypted_refresh_token) ||
      decryptToken(connection.encrypted_access_token);

    if (tokenToRevoke) {
      try {
        await fetch(
          `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tokenToRevoke)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
          }
        );
      } catch (revErr) {
        console.warn("[YouTube Service] Token revocation notice:", revErr.message);
      }
    }

    await connection.update({
      channel_id: null,
      channel_name: null,
      youtube_handle: null,
      channel_url: null,
      thumbnail_url: null,
      description: null,
      subscriber_count: 0,
      video_count: 0,
      uploads_playlist_id: null,
      available_channels_json: null,
      encrypted_access_token: null,
      encrypted_refresh_token: null,
      token_expires_at: null,
      is_connected: false,
    });
  }

  return formatPublicConnection(null);
};

module.exports = {
  YOUTUBE_READONLY_SCOPE,
  getYoutubeRedirectUri,
  fetchYoutubeChannelsFromApi,
  refreshYoutubeAccessTokenIfNeeded,
  getYoutubeAuthUrlService,
  handleYoutubeCallbackService,
  getYoutubeStatusService,
  selectYoutubeChannelService,
  disconnectYoutubeService,
  syncYoutubeFromGoogleLoginService,
  persistYoutubeTokensAndChannels,
  formatPublicConnection,
};
