import { DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, CreateBucketCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { Readable } from 'node:stream';
import { ENV, type Env } from '../config/env';

/** S3-compatible object storage (SeaweedFS locally; any S3 in production). */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger('Storage');
  private readonly s3: S3Client;
  private readonly bucket: string;

  constructor(@Inject(ENV) env: Env) {
    this.bucket = env.S3_BUCKET_MEDIA;
    this.s3 = new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: 'us-east-1',
      forcePathStyle: true,
      credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
    });
  }

  async onModuleInit(): Promise<void> {
    // Best effort: the API must still boot (and serve browsing) if object storage is briefly down.
    try {
      await this.s3.send(new HeadBucketCommand({ Bucket: this.bucket })).catch(() => this.s3.send(new CreateBucketCommand({ Bucket: this.bucket })));
    } catch (e) {
      this.logger.warn(`Object storage not reachable yet: ${(e as Error).message}`);
    }
  }

  async put(key: string, body: Buffer | Readable, contentType: string, contentLength?: number): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        ...(contentLength ? { ContentLength: contentLength } : {}),
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
  }

  /** Streams an object, honouring an HTTP Range header (needed for seeking in video). */
  async get(key: string, range?: string) {
    return this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key, ...(range ? { Range: range } : {}) }));
  }

  async delete(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}
