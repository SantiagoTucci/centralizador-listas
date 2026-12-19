export interface Env {
  DB: D1Database;
  FILES_BUCKET?: R2Bucket;
  ADMIN_TOKEN?: string;
  MAX_FILE_SIZE_BYTES?: string;
  GOOGLE_DRIVE_API_KEY?: string;
  CF_ACCOUNT_ID?: string;
  CF_API_TOKEN?: string;
  CF_D1_DATABASE_ID?: string;
  CF_WORKER_SCRIPT_NAME?: string;
}
