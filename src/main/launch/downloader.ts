import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const TRUSTED_DOWNLOAD_HOSTS = new Set([
  'piston-meta.mojang.com',
  'piston-data.mojang.com',
  'launchermeta.mojang.com',
  'launcher.mojang.com',
  'libraries.minecraft.net',
  'resources.download.minecraft.net',
  'meta.fabricmc.net',
  'maven.fabricmc.net',
  'meta.quiltmc.org',
  'maven.quiltmc.org',
  'files.minecraftforge.net',
  'maven.minecraftforge.net',
  'maven.neoforged.net',
  'api.modrinth.com',
  'cdn.modrinth.com',
  'api.curseforge.com',
  'edge.forgecdn.net',
  'mediafilez.forgecdn.net',
  'api.adoptium.net',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'repo1.maven.org',
]);

export function assertTrustedHttpsUrl(urlStr: string, extraAllowedHost?: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new Error(`Invalid download URL: ${urlStr}`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`Refused non-HTTPS download URL: ${parsed.protocol}//${parsed.host}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (
    TRUSTED_DOWNLOAD_HOSTS.has(host) ||
    host.endsWith('.mojang.com') ||
    host.endsWith('.minecraft.net') ||
    host.endsWith('.modrinth.com') ||
    host.endsWith('.forgecdn.net') ||
    host.endsWith('.fabricmc.net') ||
    host.endsWith('.quiltmc.org') ||
    host.endsWith('.minecraftforge.net') ||
    host.endsWith('.neoforged.net') ||
    host.endsWith('.adoptium.net') ||
    host.endsWith('.githubusercontent.com') ||
    (extraAllowedHost && host === extraAllowedHost.toLowerCase())
  ) {
    return parsed;
  }
  throw new Error(`Refused download from untrusted host: ${host}`);
}

export async function computeFileHash(
  filePath: string,
  algorithm: 'sha1' | 'sha256' | 'sha512'
): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash(algorithm);
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

export interface DownloadJob {
  url: string;
  destination: string;
  sha1?: string;
  sha256?: string;
  sha512?: string;
  size?: number;
  headers?: Record<string, string>;
  extraAllowedHost?: string;
  onProgress?: (downloadedBytes: number, totalBytes: number) => void;
}

export async function downloadFileVerified(
  job: DownloadJob,
  signal?: AbortSignal,
  maxRetries = 3
): Promise<void> {
  assertTrustedHttpsUrl(job.url, job.extraAllowedHost);

  // Skip if already present and verified hash matches
  if (fs.existsSync(job.destination)) {
    if (job.sha512) {
      const existing = await computeFileHash(job.destination, 'sha512');
      if (existing.toLowerCase() === job.sha512.toLowerCase()) return;
    } else if (job.sha256) {
      const existing = await computeFileHash(job.destination, 'sha256');
      if (existing.toLowerCase() === job.sha256.toLowerCase()) return;
    } else if (job.sha1) {
      const existing = await computeFileHash(job.destination, 'sha1');
      if (existing.toLowerCase() === job.sha1.toLowerCase()) return;
    } else if (job.size && fs.statSync(job.destination).size === job.size) {
      return;
    }
  }

  fs.mkdirSync(path.dirname(job.destination), { recursive: true });
  const tempPath = `${job.destination}.part-${Date.now()}`;

  let lastError: unknown = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new Error('Download cancelled.');
    }
    try {
      const response = await fetch(job.url, {
        headers: {
          'User-Agent': 'EmberClient/0.1.0 (Minecraft Java Launcher)',
          ...(job.headers ?? {}),
        },
        redirect: 'follow',
        signal,
      });

      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }

      // Validate final redirected host too
      if (response.url) {
        assertTrustedHttpsUrl(response.url, job.extraAllowedHost);
      }

      const headerLen = parseInt(response.headers.get('content-length') ?? '0', 10) || 0;
      const totalBytes = headerLen > 0 ? headerLen : job.size ?? 0;
      let downloadedBytes = 0;
      let lastReportedAt = 0;

      // Read Web ReadableStream sequentially and write each chunk completely to disk
      // before requesting the next chunk. Avoids Node Readable.fromWeb + on('data') + pipeline
      // backpressure races that can corrupt bytes mid-file on large downloads.
      const reader = response.body.getReader();
      const fh = await fs.promises.open(tempPath, 'w');
      try {
        while (true) {
          if (signal?.aborted) {
            await reader.cancel().catch(() => undefined);
            throw new Error('Download cancelled.');
          }
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            let offset = 0;
            while (offset < value.byteLength) {
              const { bytesWritten } = await fh.write(value, offset, value.byteLength - offset);
              if (bytesWritten <= 0) {
                throw new Error('Disk write returned 0 bytes.');
              }
              offset += bytesWritten;
            }
            downloadedBytes += value.byteLength;
            if (job.onProgress) {
              const now = Date.now();
              if (now - lastReportedAt >= 150 || (totalBytes > 0 && downloadedBytes >= totalBytes)) {
                lastReportedAt = now;
                job.onProgress(downloadedBytes, totalBytes);
              }
            }
          }
        }
        await fh.sync();
      } finally {
        await fh.close();
        reader.releaseLock();
      }

      const finalSize = fs.statSync(tempPath).size;
      if (headerLen > 0 && finalSize !== headerLen) {
        throw new Error(
          `Incomplete download for ${path.basename(job.destination)} (${finalSize}/${headerLen} bytes)`
        );
      }
      if (job.size && job.size > 0 && finalSize !== job.size) {
        throw new Error(
          `Size mismatch for ${path.basename(job.destination)} (${finalSize}/${job.size} bytes)`
        );
      }
      if (job.onProgress) {
        job.onProgress(finalSize, totalBytes > 0 ? totalBytes : finalSize);
      }

      if (job.sha512) {
        const actual = await computeFileHash(tempPath, 'sha512');
        if (actual.toLowerCase() !== job.sha512.toLowerCase()) {
          throw new Error(`SHA-512 verification failed for ${path.basename(job.destination)}`);
        }
      } else if (job.sha256) {
        const actual = await computeFileHash(tempPath, 'sha256');
        if (actual.toLowerCase() !== job.sha256.toLowerCase()) {
          throw new Error(`SHA-256 verification failed for ${path.basename(job.destination)}`);
        }
      } else if (job.sha1) {
        const actual = await computeFileHash(tempPath, 'sha1');
        if (actual.toLowerCase() !== job.sha1.toLowerCase()) {
          throw new Error(`SHA-1 verification failed for ${path.basename(job.destination)}`);
        }
      }

      try {
        if (fs.existsSync(job.destination)) fs.unlinkSync(job.destination);
      } catch {
        // ignore if rename overwrites it
      }
      fs.renameSync(tempPath, job.destination);
      return;
    } catch (err) {
      lastError = err;
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      } catch {
        // ignore cleanup errors
      }
      if (signal?.aborted) throw new Error('Download cancelled.');
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }

  throw new Error(
    `Failed to download ${path.basename(job.destination)}: ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }`
  );
}

export async function runDownloadQueue(
  jobs: DownloadJob[],
  concurrency: number,
  onProgress: (completed: number, total: number) => void,
  signal?: AbortSignal
): Promise<void> {
  if (jobs.length === 0) {
    onProgress(0, 0);
    return;
  }

  const limit = Math.max(1, Math.min(16, concurrency));
  let index = 0;
  let completed = 0;
  const total = jobs.length;

  async function worker(): Promise<void> {
    while (index < total) {
      if (signal?.aborted) throw new Error('Download cancelled.');
      const current = jobs[index++];
      await downloadFileVerified(current, signal);
      completed++;
      onProgress(completed, total);
    }
  }

  const workers = Array.from({ length: Math.min(limit, total) }, () => worker());
  await Promise.all(workers);
}
