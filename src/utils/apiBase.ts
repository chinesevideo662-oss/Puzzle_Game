const DEFAULT_CLOUD_ORIGIN = 'https://ais-pre-r2l44dxxjedrjvfqcdjri6-1030213297061.asia-east1.run.app';

function detectNativeCapacitorRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
    AndroidAdMobBridge?: unknown;
  };
  if (w.Capacitor?.isNativePlatform?.()) return true;
  if (w.AndroidAdMobBridge) return true;
  const proto = window.location?.protocol || '';
  if (proto === 'capacitor:' || proto === 'file:') return true;
  return false;
}

export function getApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '');
  if (configured && !configured.includes('localhost') && !configured.includes('127.0.0.1')) {
    return configured;
  }
  if (detectNativeCapacitorRuntime()) {
    return DEFAULT_CLOUD_ORIGIN;
  }
  return '';
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalized}` : normalized;
}
