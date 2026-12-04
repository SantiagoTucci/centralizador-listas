export interface Env {
  DB: D1Database;
  FILES_BUCKET?: R2Bucket;
  ADMIN_TOKEN?: string;
  MAX_FILE_SIZE_BYTES?: string;
  GOOGLE_DRIVE_API_KEY?: string;
}
