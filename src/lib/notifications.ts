export type BrowserNotificationPermission =
  | NotificationPermission
  | "unsupported";

export interface NotificationDiagnostics {
  supported: boolean;
  pushSupported: boolean;
  permission: BrowserNotificationPermission;
  isSecureContext: boolean;
  isIosSafariNotInstalled: boolean;
}

function detectIosSafariNotInstalled(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === "MacIntel" &&
      window.navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const navWithStandalone = window.navigator as Navigator & {
    standalone?: boolean;
  };
  const isStandalone =
    Boolean(navWithStandalone.standalone) ||
    window.matchMedia("(display-mode: standalone)").matches;
  return !isStandalone;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function getNotificationDiagnostics(): NotificationDiagnostics {
  if (typeof window === "undefined") {
    return {
      supported: false,
      pushSupported: false,
      permission: "unsupported",
      isSecureContext: true,
      isIosSafariNotInstalled: false,
    };
  }
  const isIosSafariNotInstalled = detectIosSafariNotInstalled();
  const supported = "Notification" in window;
  const pushSupported =
    supported &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    window.isSecureContext;
  return {
    supported,
    pushSupported,
    permission: supported ? Notification.permission : "unsupported",
    isSecureContext: window.isSecureContext,
    isIosSafariNotInstalled,
  };
}

let swRegisterPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export async function registerNotificationWorker(): Promise<ServiceWorkerRegistration | null> {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator) ||
    !window.isSecureContext
  ) {
    return null;
  }
  if (!swRegisterPromise) {
    swRegisterPromise = navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(async (reg) => {
        try {
          const ready = await Promise.race([
            navigator.serviceWorker.ready,
            new Promise<ServiceWorkerRegistration>((resolve) =>
              setTimeout(() => resolve(reg), 2500)
            ),
          ]);
          return ready;
        } catch {
          return reg;
        }
      })
      .catch(() => null);
  }
  return swRegisterPromise;
}

export async function subscribeBrowserToWebPush(): Promise<{
  subscribed: boolean;
  reason?: string;
}> {
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    Notification.permission !== "granted"
  ) {
    return { subscribed: false, reason: "permission_not_granted" };
  }

  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    return { subscribed: false, reason: "push_unsupported" };
  }

  let publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "";
  if (!publicKey) {
    try {
      const res = await fetch("/api/push/subscribe", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { publicKey?: string | null };
        publicKey = json.publicKey?.trim() || "";
      }
    } catch {
      // ignora erro de rede
    }
  }
  if (!publicKey) {
    return { subscribed: false, reason: "missing_vapid_key" };
  }

  try {
    const reg = await registerNotificationWorker();
    if (!reg || !reg.pushManager) {
      return { subscribed: false, reason: "sw_unavailable" };
    }

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      return { subscribed: false, reason: "invalid_subscription" };
    }

    const res = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint: json.endpoint,
        keys: {
          p256dh: json.keys.p256dh,
          auth: json.keys.auth,
        },
      }),
    });

    if (!res.ok) {
      return { subscribed: false, reason: "server_rejected" };
    }

    return { subscribed: true };
  } catch {
    return { subscribed: false, reason: "subscribe_failed" };
  }
}

export async function requestBrowserNotificationPermission(): Promise<{
  diagnostics: NotificationDiagnostics;
  pushSubscribed: boolean;
}> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return {
      diagnostics: getNotificationDiagnostics(),
      pushSubscribed: false,
    };
  }
  try {
    await registerNotificationWorker();
    await Notification.requestPermission();
  } catch {
    // Alguns navegadores rejeitam promise se bloqueado por política
  }
  const diagnostics = getNotificationDiagnostics();
  let pushSubscribed = false;
  if (diagnostics.permission === "granted") {
    const subRes = await subscribeBrowserToWebPush();
    pushSubscribed = subRes.subscribed;
  }
  return { diagnostics, pushSubscribed };
}

export async function sendTestPushOrLocal(): Promise<{
  delivered: boolean;
  via: "server_push" | "local" | "none";
}> {
  const subRes = await subscribeBrowserToWebPush();
  if (subRes.subscribed) {
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      if (res.ok) {
        const json = (await res.json()) as { ok?: boolean };
        if (json.ok) {
          return { delivered: true, via: "server_push" };
        }
      }
    } catch {
      // fallback local abaixo
    }
  }

  const localOk = await showBrowserNotification({
    title: "Teste de alerta do Ciro",
    body: "As notificações estão funcionando neste dispositivo.",
    tag: `ciro-test-${Date.now()}`,
  });
  return {
    delivered: localOk,
    via: localOk ? "local" : "none",
  };
}

export async function showBrowserNotification(opts: {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    Notification.permission !== "granted"
  ) {
    return false;
  }

  const notificationOptions: NotificationOptions & { renotify?: boolean } = {
    body: opts.body,
    icon: "/ciro-favicon.png",
    badge: "/ciro-favicon.png",
    tag: opts.tag,
    renotify: Boolean(opts.tag),
    data: { url: opts.url ?? "/" },
  };

  // Preferir ServiceWorkerRegistration.showNotification (obrigatório no Chrome Android e PWAs)
  try {
    const reg = await registerNotificationWorker();
    if (reg && typeof reg.showNotification === "function") {
      await reg.showNotification(opts.title, notificationOptions);
      return true;
    }
  } catch {
    // Fallback para construtor direto abaixo
  }

  try {
    const n = new Notification(opts.title, {
      body: opts.body,
      icon: "/ciro-favicon.png",
      tag: opts.tag,
    });
    n.onclick = () => {
      window.focus();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}
