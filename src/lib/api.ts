export class ApiError extends Error {
  status: number;
  code?: string;
  extra?: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

let inMemoryToken: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function registerUnauthorizedHandler(cb: (() => void) | null): void {
  onUnauthorizedCallback = cb;
}

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  return err instanceof TypeError;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  requireAuth = false
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const isIdempotentRead = method === 'GET' || method === 'HEAD';
  const headers: Record<string, string> = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  if (requireAuth && inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }

  const maxAttempts = isIdempotentRead ? 3 : 1;
  let res: Response | null = null;
  let lastErr: unknown = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      res = await fetch(path, { ...options, headers, credentials: 'include' });
      break;
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts - 1 && (typeof navigator === 'undefined' || navigator.onLine)) {
        await sleep(attempt === 0 ? 400 : 1000);
        continue;
      }
    }
  }

  if (!res) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new ApiError(
        isIdempotentRead
          ? 'انقطع الاتصال بالإنترنت. يرجى التحقق من الشبكة والمحاولة مرة أخرى.'
          : 'انقطع الاتصال بالإنترنت. لم يتم تأكيد الحفظ على الخادم بعد.',
        0,
        'NETWORK_OFFLINE'
      );
    }
    if (isNetworkError(lastErr)) {
      throw new ApiError(
        isIdempotentRead
          ? 'تعذر الاتصال بالخادم مؤقتاً، يرجى المحاولة مرة أخرى.'
          : 'تعذر الاتصال بالخادم أثناء الحفظ، يرجى المحاولة مرة أخرى.',
        0,
        'NETWORK_ERROR'
      );
    }
    throw new ApiError('تعذر الاتصال بالخادم، يرجى المحاولة مرة أخرى.', 0, 'NETWORK_ERROR');
  }

  if (!res.ok) {
    let payload: Record<string, unknown> = {};
    try {
      payload = (await res.json()) as Record<string, unknown>;
    } catch {
      // ignore non-json errors
    }
    const msg =
      typeof payload.error === 'string'
        ? payload.error
        : 'تعذر إتمام الطلب، يرجى المحاولة مرة أخرى.';
    if (res.status === 401 && requireAuth && onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
    throw new ApiError(
      msg,
      res.status,
      typeof payload.code === 'string' ? payload.code : undefined,
      payload
    );
  }

  return (await res.json()) as T;
}

const SUPPORTED_DIRECT_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/bmp',
]);

const MAX_SAFE_UPLOAD_BYTES = 50 * 1024 * 1024;
const DIRECT_ORIGINAL_MAX_BYTES = 4 * 1024 * 1024;
const DEFAULT_CHUNK_SIZE = 384 * 1024;
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_RETRIES = 3;

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    binary += String.fromCharCode.apply(null, slice as unknown as number[]);
  }
  return btoa(binary);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function jsonPostWithRetry<T>(
  path: string,
  body: Record<string, unknown>,
  retries = MAX_RETRIES
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (inMemoryToken) {
        headers.Authorization = `Bearer ${inMemoryToken}`;
      }
      const res = await fetchWithTimeout(path, {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify(body),
      });

      if (res.ok) {
        return (await res.json()) as T;
      }

      let msg = 'تعذر رفع الصورة، يرجى المحاولة مرة أخرى.';
      try {
        const payload = (await res.json()) as { error?: string };
        if (typeof payload.error === 'string' && payload.error.trim()) {
          msg = payload.error;
        }
      } catch {
        // ignore non-json body
      }

      if (res.status === 401 && onUnauthorizedCallback) {
        onUnauthorizedCallback();
      }

      // Do not retry non-transient client errors
      if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
        throw new ApiError(msg, res.status);
      }

      lastErr = new ApiError(msg, res.status);
    } catch (err) {
      if (err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429) {
        throw err;
      }
      lastErr = err;
    }

    if (attempt < retries - 1) {
      await sleep(attempt === 0 ? 600 : 1500);
    }
  }

  if (lastErr instanceof ApiError) {
    throw lastErr;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new ApiError('انقطع الاتصال بالإنترنت أثناء رفع الصورة. لم يتم تغيير الصورة السابقة.', 0, 'NETWORK_OFFLINE');
  }
  if (lastErr instanceof DOMException && lastErr.name === 'AbortError') {
    throw new ApiError('انتهت مهلة رفع الصورة. يرجى المحاولة مجدداً باتصال أفضل.', 0, 'TIMEOUT');
  }
  throw new ApiError('تعذر الاتصال بالخادم أثناء رفع الصورة. يرجى المحاولة مرة أخرى.', 0, 'NETWORK_ERROR');
}

/**
 * Decodes an image file via createImageBitmap (preserving EXIF orientation on phones)
 * or <img>, and outputs a crisp high-resolution JPEG blob.
 */
async function convertToSafeJpeg(
  file: File,
  maxDimension = 1600,
  quality = 0.90
): Promise<Blob | null> {
  const drawToBlob = (
    source: CanvasImageSource,
    naturalW: number,
    naturalH: number
  ): Promise<Blob | null> => {
    if (!naturalW || !naturalH) return Promise.resolve(null);
    let w = naturalW;
    let h = naturalH;
    const longest = Math.max(w, h);
    if (longest > maxDimension) {
      const ratio = maxDimension / longest;
      w = Math.max(1, Math.round(w * ratio));
      h = Math.max(1, Math.round(h * ratio));
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return Promise.resolve(null);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, w, h);
    return new Promise((resolve) => {
      canvas.toBlob(
        (blob) => {
          resolve(blob && blob.size > 0 ? blob : null);
        },
        'image/jpeg',
        quality
      );
    });
  };

  // Attempt 1: createImageBitmap with EXIF orientation support
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      try {
        const blob = await drawToBlob(bitmap, bitmap.width, bitmap.height);
        if (blob) return blob;
      } finally {
        bitmap.close();
      }
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  // Attempt 2: HTMLImageElement
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      try {
        const blob = await drawToBlob(img, img.naturalWidth, img.naturalHeight);
        resolve(blob);
      } catch {
        resolve(null);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

async function verifyUploadedUrlReachable(url: string): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchWithTimeout(
        url,
        { method: 'HEAD', credentials: 'include' },
        10_000
      );
      if (res.ok) {
        return;
      }
    } catch {
      // retry once
    }
    if (attempt === 0) await sleep(400);
  }
  throw new ApiError('تم رفع الصورة ولكن تعذر التحقق من عرضها. يرجى المحاولة مرة أخرى.', 500);
}

async function uploadBlobChunked(
  blob: Blob,
  onProgress?: (pct: number) => void
): Promise<{ url: string; filename: string; size_bytes: number; mime: string }> {
  const arrayBuffer = await blob.arrayBuffer();
  const fullBytes = new Uint8Array(arrayBuffer);
  if (fullBytes.length < 12) {
    throw new ApiError('ملف الصورة فارغ أو تالف.', 400);
  }

  onProgress?.(5);

  const initRes = await jsonPostWithRetry<{ upload_id: string; chunk_size: number }>(
    '/api/admin/upload/init',
    {
      total_bytes: fullBytes.length,
      total_chunks: Math.ceil(fullBytes.length / DEFAULT_CHUNK_SIZE),
      mime: blob.type || 'image/jpeg',
    }
  );

  const uploadId = initRes.upload_id;
  const chunkSize = Math.min(Math.max(Number(initRes.chunk_size) || DEFAULT_CHUNK_SIZE, 64 * 1024), 1024 * 1024);
  const totalChunks = Math.ceil(fullBytes.length / chunkSize);

  for (let index = 0; index < totalChunks; index++) {
    const start = index * chunkSize;
    const end = Math.min(start + chunkSize, fullBytes.length);
    const slice = fullBytes.subarray(start, end);
    const dataBase64 = uint8ArrayToBase64(slice);

    await jsonPostWithRetry<{ ok: boolean; index: number; received_bytes: number }>(
      '/api/admin/upload/chunk',
      {
        upload_id: uploadId,
        index,
        data_base64: dataBase64,
      }
    );

    const pct = Math.min(88, Math.round(8 + ((index + 1) / totalChunks) * 80));
    onProgress?.(pct);
  }

  const completeRes = await jsonPostWithRetry<{
    url: string;
    filename: string;
    size_bytes: number;
    mime: string;
    verified?: boolean;
  }>('/api/admin/upload/complete', {
    upload_id: uploadId,
    variant: 'original',
  });

  if (
    !completeRes ||
    completeRes.verified !== true ||
    !completeRes.url ||
    !completeRes.url.startsWith('/uploads/') ||
    !(completeRes.size_bytes > 0)
  ) {
    throw new ApiError('لم يؤكد الخادم حفظ الصورة بشكل صحيح. يرجى المحاولة مرة أخرى.', 500);
  }

  onProgress?.(94);
  await verifyUploadedUrlReachable(completeRes.url);
  onProgress?.(100);

  return {
    url: completeRes.url,
    filename: completeRes.filename,
    size_bytes: completeRes.size_bytes,
    mime: completeRes.mime,
  };
}

/**
 * Reliably uploads student/star/logo photos across small, large, and phone formats
 * (including HEIC/HEIF/AVIF conversion when supported by the browser).
 * Uses chunked JSON uploads with timeouts, automatic retries, progress updates,
 * and server-side + reachability verification before reporting success.
 */
export async function uploadImageFile(
  file: File,
  onProgress?: (pct: number) => void
): Promise<{
  url: string;
  original_url: string;
  thumb_url: string;
  size_bytes: number;
}> {
  if (!file || file.size === 0) {
    throw new ApiError('ملف الصورة فارغ أو غير صالح.', 400);
  }
  if (file.size > MAX_SAFE_UPLOAD_BYTES) {
    throw new ApiError('حجم الملف كبير جداً (يتجاوز الحد الأقصى الآمن 50 ميجابايت).', 413);
  }

  onProgress?.(2);

  const rawMime = (file.type || '').toLowerCase();
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const isHeicLike =
    rawMime.includes('heic') ||
    rawMime.includes('heif') ||
    rawMime.includes('avif') ||
    ext === 'heic' ||
    ext === 'heif' ||
    ext === 'avif';
  const isDirectSupported = SUPPORTED_DIRECT_MIMES.has(rawMime) && !isHeicLike;

  let uploadBlob: Blob = file;

  if (isHeicLike || !isDirectSupported) {
    const converted = await convertToSafeJpeg(file, 1600, 0.9);
    if (converted) {
      uploadBlob = converted;
    } else if (isHeicLike) {
      throw new ApiError(
        'صيغة الصورة (HEIC/AVIF) غير مدعومة في هذا المتصفح. يرجى اختيار صورة JPG أو PNG.',
        400
      );
    }
    // If MIME was merely empty (some Android pickers), still try sending raw so server inspects magic bytes
  } else if (rawMime !== 'image/gif' && file.size > DIRECT_ORIGINAL_MAX_BYTES) {
    // Large phone photo (> 4 MB): generate a crisp high-res JPEG copy for fast reliable upload
    const converted = await convertToSafeJpeg(file, 1600, 0.9);
    if (converted && converted.size < file.size) {
      uploadBlob = converted;
    }
  }

  const uploaded = await uploadBlobChunked(uploadBlob, onProgress);

  return {
    url: uploaded.url,
    original_url: uploaded.url,
    thumb_url: uploaded.url,
    size_bytes: uploaded.size_bytes,
  };
}

export async function uploadImageDataUrl(dataUrl: string): Promise<{ url: string }> {
  return apiRequest<{ url: string }>(
    '/api/admin/upload',
    {
      method: 'POST',
      body: JSON.stringify({ dataUrl }),
    },
    true
  );
}

export async function downloadProtectedFile(path: string, filename: string): Promise<void> {
  const headers: Record<string, string> = {};
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  const res = await fetch(path, { headers, credentials: 'include' });
  if (!res.ok) {
    throw new ApiError('تعذر تنزيل الملف المطلوب.', res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });
}
