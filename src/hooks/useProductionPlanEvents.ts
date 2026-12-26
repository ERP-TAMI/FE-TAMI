import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { env } from "@/config/env";
import { triggerRefresh } from "@/lib/apiClient";
import { useAuthStore } from "@/store/authStore";
import { productionPlanKeys } from "@/api/productionPlan.keys";

export type SseConnectionState = "connecting" | "connected" | "reconnecting" | "replaced";

const STABLE_CONNECTION_MS = 30_000;

export function useProductionPlanEvents(options: {
  enabled: boolean;
  onScopeUpdated?: () => void;
}) {
  const { enabled, onScopeUpdated } = options;
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<SseConnectionState>("connecting");
  const onScopeUpdatedRef = useRef(onScopeUpdated);
  onScopeUpdatedRef.current = onScopeUpdated;

  useEffect(() => {
    if (!enabled) return;

    let stopped = false;
    let attempt = 0;
    let reconnectTimer: number | null = null;
    let invalidateTimer: number | null = null;
    let abortController: AbortController | null = null;

    const scheduleInvalidate = (isScopeChange: boolean) => {
      if (isScopeChange) {
        void queryClient.invalidateQueries({ queryKey: productionPlanKeys.all });
        onScopeUpdatedRef.current?.();
        return;
      }
      if (invalidateTimer !== null) return;
      invalidateTimer = window.setTimeout(() => {
        invalidateTimer = null;
        void queryClient.invalidateQueries({ queryKey: productionPlanKeys.lists() });
        void queryClient.invalidateQueries({ queryKey: productionPlanKeys.details() });
        void queryClient.invalidateQueries({
          queryKey: [...productionPlanKeys.all, "workshops"],
        });
      }, 300);
    };

    const connect = async () => {
      if (stopped) return;
      abortController = new AbortController();
      setStatus(attempt === 0 ? "connecting" : "reconnecting");

      try {
        let token = useAuthStore.getState().accessToken;
        if (!token) {
          token = await triggerRefresh();
        }
        if (stopped) return;
        if (!token) {
          // Nếu vẫn đang đăng nhập nhưng refresh lỗi mạng tạm thời → ném lỗi để tự backoff reconnect
          if (useAuthStore.getState().status === "authenticated") {
            throw new Error("SSE missing token");
          }
          return;
        }

        const baseUrl = env.VITE_API_BASE_URL.replace(/\/$/, "");
        let response = await fetch(`${baseUrl}/production-plans/events`, {
          method: "GET",
          headers: {
            Accept: "text/event-stream",
            Authorization: `Bearer ${token}`,
          },
          credentials: "include",
          signal: abortController.signal,
        });

        if (response.status === 401 && !stopped) {
          const refreshed = await triggerRefresh();
          if (refreshed && !stopped) {
            response = await fetch(`${baseUrl}/production-plans/events`, {
              method: "GET",
              headers: {
                Accept: "text/event-stream",
                Authorization: `Bearer ${refreshed}`,
              },
              credentials: "include",
              signal: abortController.signal,
            });
          }
        }

        if (response.status === 403) {
          // Tài khoản không có quyền xem KHSX → dừng hẳn, không lặp reconnect vô hạn
          stopped = true;
          return;
        }

        if (!response.ok || !response.body) {
          throw new Error(`SSE status ${response.status}`);
        }

        const wasReconnecting = attempt > 0;
        setStatus("connected");
        const stableTimer = window.setTimeout(() => {
          attempt = 0;
        }, STABLE_CONNECTION_MS);

        if (wasReconnecting) {
          void queryClient.invalidateQueries({ queryKey: productionPlanKeys.all });
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        try {
          while (!stopped) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            const blocks = buffer.split(/\r?\n\r?\n/);
            buffer = blocks.pop() ?? "";

            for (const block of blocks) {
              const trimmed = block.trim();
              if (!trimmed || trimmed.startsWith(":")) continue;

              let eventName = "";
              for (const line of trimmed.split(/\r?\n/)) {
                if (line.startsWith("event:")) {
                  eventName = line.slice(6).trim();
                }
              }
              if (!eventName) continue;
              if (eventName === "connection:replaced") {
                stopped = true;
                setStatus("replaced");
                return;
              }
              scheduleInvalidate(eventName === "scope:updated");
            }
          }
        } finally {
          window.clearTimeout(stableTimer);
        }
      } catch {
        // Sẽ tự reconnect bên dưới nếu chưa bị hủy
      }

      if (!stopped) {
        attempt += 1;
        setStatus("reconnecting");
        const delayMs = Math.min(30_000, 1000 * Math.pow(2, Math.min(attempt - 1, 5)));
        reconnectTimer = window.setTimeout(() => {
          void connect();
        }, delayMs);
      }
    };

    void connect();

    return () => {
      stopped = true;
      abortController?.abort();
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (invalidateTimer !== null) window.clearTimeout(invalidateTimer);
    };
  }, [enabled, queryClient]);

  return { status };
}
