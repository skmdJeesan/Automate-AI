import { cert, initializeApp } from 'firebase-admin/app'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const config_path = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../serviceAccountKey.json'
)
const service_account = process.env.FIREBASE_SERVICE_ACCOUNT
  ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
  : JSON.parse(readFileSync(config_path, 'utf8'))

export const app = initializeApp({
  credential: cert(service_account)
});
