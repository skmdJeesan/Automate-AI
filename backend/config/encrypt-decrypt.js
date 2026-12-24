import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const algorithm = 'aes-256-gcm'
const ivLength = 16
const authTagLength = 16
const hexPattern = /^[\da-f]+$/i

function getEncryptionKey() {
  const key = process.env.ENCRYPTION_KEY?.trim()

  if (!key || !/^[\da-f]{64}$/i.test(key)) {
    throw new Error('ENCRYPTION_KEY must be set to exactly 64 hexadecimal characters.')
  }

  return Buffer.from(key, 'hex')
}

export function encrypt(plaintext) {
  if (typeof plaintext !== 'string') {
    throw new TypeError('Plaintext must be a string.')
  }

  const iv = randomBytes(ivLength)
  const cipher = createCipheriv(algorithm, getEncryptionKey(), iv)
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ])

  return JSON.stringify({
    iv: iv.toString('hex'),
    authTag: cipher.getAuthTag().toString('hex'),
    encryptedData: encrypted.toString('hex'),
  })
}

export function decrypt(encryptedValue) {
  if (typeof encryptedValue !== 'string') {
    throw new TypeError('Encrypted value must be a string.')
  }

  const payload = JSON.parse(encryptedValue)
  const { iv, authTag, encryptedData } = payload ?? {}

  if (
    typeof iv !== 'string' ||
    iv.length !== ivLength * 2 ||
    !hexPattern.test(iv) ||
    typeof authTag !== 'string' ||
    authTag.length !== authTagLength * 2 ||
    !hexPattern.test(authTag) ||
    typeof encryptedData !== 'string' ||
    encryptedData.length % 2 !== 0 ||
    (encryptedData.length > 0 && !hexPattern.test(encryptedData))
  ) {
    throw new Error('Encrypted value has an invalid format.')
  }

  const decipher = createDecipheriv(algorithm, getEncryptionKey(), Buffer.from(iv, 'hex'))
  decipher.setAuthTag(Buffer.from(authTag, 'hex'))

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedData, 'hex')),
    decipher.final(),
  ])

  return decrypted.toString('utf8')
}