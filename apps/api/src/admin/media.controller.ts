import { Controller, Get, Header, Headers, Inject, NotFoundException, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { Readable } from 'node:stream';
import { Public } from '../common/auth.decorators';
import { StorageService } from '../common/storage.service';

/**
 * Public read-through proxy for uploaded media, with Range support (needed to seek in video).
 * In production a CDN sits in front; objects are immutable (random key per upload), so caching is aggressive.
 */
@Public()
@Controller({ path: 'media', version: '1' })
export class MediaController {
  constructor(@Inject(StorageService) private readonly storage: StorageService) {}

  @Get('*path')
  @Header('Cross-Origin-Resource-Policy', 'cross-origin')
  async serve(@Param('path') parts: string[] | string, @Headers('range') range: string | undefined, @Res() res: Response): Promise<void> {
    const key = Array.isArray(parts) ? parts.join('/') : parts;
    // Only objects under movies/ are public; this keeps any other bucket content private.
    if (!/^movies\/[0-9a-f-]{36}\/[\w.-]+$/.test(key)) throw new NotFoundException();
    try {
      const obj = await this.storage.get(key, range);
      res.status(range && obj.ContentRange ? 206 : 200);
      res.setHeader('Content-Type', obj.ContentType ?? 'application/octet-stream');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (obj.ContentLength != null) res.setHeader('Content-Length', String(obj.ContentLength));
      if (obj.ContentRange) res.setHeader('Content-Range', obj.ContentRange);
      (obj.Body as Readable).on('error', () => res.destroy()).pipe(res);
    } catch (e) {
      if ((e as { name?: string }).name === 'NoSuchKey') throw new NotFoundException();
      throw e;
    }
  }
}
