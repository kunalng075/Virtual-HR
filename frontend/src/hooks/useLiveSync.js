import { useCallback, useEffect, useRef, useState } from "react";
import { getToken, getWsUrl } from "../api/client";
import { formatShortTime } from "../utils/formatters";

const POLL_FALLBACK_MS = 5000;

export function useLiveSync(onRefresh) {
  const [wsConnected, setWsConnected] = useState(false);

  useEffect(() => {
    let active = true;
    let ws = null;
    let reconnectTimer = null;

    function connect() {
      const token = getToken();
      if (!token || !active) return;

      try {
        ws = new WebSocket(getWsUrl(token));
      } catch {
        setWsConnected(false);
        return;
      }

      ws.onopen = () => {
        if (active) setWsConnected(true);
      };

      ws.onmessage = () => {
        if (active) onRefresh({ isBackground: true });
      };

      ws.onclose = () => {
        if (!active) return;
        setWsConnected(false);
        reconnectTimer = setTimeout(connect, 4000);
      };

      ws.onerror = () => {
        ws?.close();
      };
    }

    connect();

    const pollId = setInterval(() => {
      onRefresh({ isBackground: true });
    }, POLL_FALLBACK_MS);

    return () => {
      active = false;
      clearInterval(pollId);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [onRefresh]);

  return wsConnected;
}

export function useWorkspaceSync(fetcher, showToast) {
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState("");
  const [lastSyncedAt, setLastSyncedAt] = useState("");

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const isPollingRef = useRef(false);
  const queuedRefreshRef = useRef(false);
  const disconnectNotifiedRef = useRef(false);

  const refresh = useCallback(
    async ({ isBackground = false } = {}) => {
      if (isPollingRef.current) {
        queuedRefreshRef.current = true;
        return;
      }
      isPollingRef.current = true;
      try {
        await fetcherRef.current({ isBackground });
        setSyncError("");
        disconnectNotifiedRef.current = false;
        setLastSyncedAt(formatShortTime(new Date().toISOString()));
      } catch (err) {
        const msg = isBackground ? "Connection interrupted — retrying automatically" : err.message;
        setSyncError(msg);
        if (!disconnectNotifiedRef.current) {
          disconnectNotifiedRef.current = true;
          showToast?.({
            type: "error",
            title: "Workspace sync interrupted",
            message: isBackground ? "Trying to reconnect to live updates automatically." : err.message,
          });
        }
      } finally {
        isPollingRef.current = false;
        setLoading(false);
        if (queuedRefreshRef.current) {
          queuedRefreshRef.current = false;
          refresh({ isBackground: true });
        }
      }
    },
    [showToast]
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  const wsConnected = useLiveSync(refresh);

  const liveSyncInfo = {
    label: syncError ? "Reconnecting" : wsConnected ? "Live" : "Auto-sync",
    title: syncError
      ? `${syncError}${lastSyncedAt ? ` (last synced ${lastSyncedAt})` : ""}. Click to retry.`
      : `${wsConnected ? "Real-time WebSocket connected" : "Automatic 5-second sync active"}${lastSyncedAt ? ` • Updated ${lastSyncedAt}` : ""}`,
    hasError: Boolean(syncError),
    onRetry: () => {
      disconnectNotifiedRef.current = false;
      refresh();
    },
  };

  return { loading, syncError, refresh, liveSyncInfo };
}
