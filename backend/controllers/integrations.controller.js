import { google } from "googleapis"
import { google_oauth_client, scopes } from "../config/google_oauth.js"
import jwt from 'jsonwebtoken'
import Integration from "../models/integration.model.js"
import { encrypt } from "../config/encrypt-decrypt.js"

export const connect_google = async (req, res) => {
  try {
    const user_id = req.user._id
    const state = jwt.sign({
      user_id: String(user_id),
      purpose: 'google-oauth'
    },
      process.env.JWT_SECRET,
      { expiresIn: '10m' }
    )

    const url = google_oauth_client.generateAuthUrl({
      access_type: 'offline',
      scope: scopes,
      include_granted_scopes: true,
      state,
      prompt: 'consent'
    })

    return res.status(200).json({ success: true, url })
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: `google connect error: ${error}`
    })
  }
}

export const google_callback = async (req, res) => {
  try {
    const { state, code, error } = req.query
    if (error) return res.status(400).json({ message: `google authorization error!` })

    const decoded = jwt.verify(state, process.env.JWT_SECRET)
    if (!decoded.user_id || decoded.purpose !== 'google-oauth') {
      return res.status(400).json({ message: `invalid oauth state!` })
    }

    const { tokens } = await google_oauth_client.getToken(code)
    if (!tokens.access_token) {
      throw new Error('Google did not return an access token.')
    }

    google_oauth_client.setCredentials(tokens)

    const oauth2 = google.oauth2({
      version: 'v2',
      auth: google_oauth_client
    })

    const { data: profile } = await oauth2.userinfo.get()
    if (!profile.id || !profile.email) {
      return res.status(400).json({ message: `unable to identify the google account!` })
    }

    const filter = {
      user_id: decoded.user_id,
      provider: 'google',
      provider_account_id: profile.id
    }

    let connection = await Integration.findOne(filter).select('+tokens.access_token +tokens.refresh_token')
    if (!connection) {
      connection = new Integration({
        ...filter,
        services: [],
        tokens: {}
      })
    }

    if (!tokens.refresh_token && (
      !connection.tokens?.refresh_token || connection.status === 'expired'
    )) {
      return res.status(400).json({
        success: false,
        message: 'Google did not issue a new refresh token. Revoke Automate AI access from your Google Account permissions, then connect again.'
      })
    }

    connection.services = [
      ...new Set([
        ...(connection.services || []),
        'gmail', 'calendar'
      ])
    ]

    if (tokens.access_token)
      connection.set('tokens.access_token', encrypt(tokens.access_token))
    if (tokens.refresh_token)
      connection.set('tokens.refresh_token', encrypt(tokens.refresh_token))
    if (tokens.expiry_date)
      connection.set('tokens.expires_at', new Date(tokens.expiry_date))

    connection.set('account.email', profile.email)
    connection.set('account.display_name', profile.name || '')

    connection.scopes = tokens.scope ? tokens.scope.split(' ') : scopes
    connection.status = 'connected'
    connection.connected_at = new Date()

    await connection.save()
    return res.redirect(`${process.env.FRONTEND_URL}/integrations?google=connected`)
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Google callback failed.',
    })
  }
}

const INSTAGRAM_APP_ID = process.env.INSTAGRAM_APP_ID
const INSTAGRAM_CONFIG_ID = process.env.INSTAGRAM_CONFIG_ID
const INSTAGRAM_APP_SECRET = process.env.INSTAGRAM_APP_SECRET
const INSTAGRAM_REDIRECT_URI = process.env.INSTAGRAM_REDIRECT_URI
const INSTAGRAM_GRAPH_VERSION = process.env.INSTAGRAM_GRAPH_VERSION || 'v27.0'

const INSTAGRAM_SCOPES = [
  'instagram_basic',
  'instagram_content_publish',
  'pages_read_engagement'
]

export const connect_instagram = async (req, res) => {
  try {
    const user_id = req.user._id
    const state = jwt.sign({
      user_id: String(user_id),
      purpose: 'instagram-oauth'
    },
      process.env.JWT_SECRET,
      { expiresIn: '10m' }
    )

    // https://www.facebook.com/dialog/oauth?client_id=4330104780613780&config_id=2048083026158459&display=popup&override_default_response_type=true&redirect_uri=https%3A%2F%2Fdolly-viewing-unwind.ngrok-free.dev%2Fapi%2Fintegrations%2Finstagram%2Fcallback&response_type=code&state=%3CSTATE%3E&prompt=login

    const url = `https://www.facebook.com/dialog/oauth?client_id=${INSTAGRAM_APP_ID}&config_id=${INSTAGRAM_CONFIG_ID}&display=popup&override_default_response_type=true&redirect_uri=${encodeURIComponent(INSTAGRAM_REDIRECT_URI)}&response_type=code&state=${state}&scope=${INSTAGRAM_SCOPES.join(',')}&prompt=login`

    return res.status(200).json({ success: true, url })
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: `instagram connect error: ${error}`
    })
  }
}

export const instagram_callback = async (req, res) => {
  try {
    const { state, code, error } = req.query
    if (error) return res.status(400).json({ message: `instagram authorization error!` })

    const decoded = jwt.verify(state, process.env.JWT_SECRET)
    if (!decoded.user_id || decoded.purpose !== 'instagram-oauth') {
      return res.status(400).json({ message: `invalid oauth state!` })
    }

    const token_response = await fetch(`https://graph.facebook.com/${INSTAGRAM_GRAPH_VERSION}/oauth/access_token?client_id=${INSTAGRAM_APP_ID}&redirect_uri=${encodeURIComponent(INSTAGRAM_REDIRECT_URI)}&client_secret=${INSTAGRAM_APP_SECRET}&code=${code}`, { method: 'GET' })

    const token_response_data = await token_response.json()
    if (!token_response_data.access_token) {
      throw new Error('Instagram did not return an access token.')
    }

    const user_access_token = token_response_data.access_token

    const assigned_accounts_url = new URL(`https://graph.facebook.com/${INSTAGRAM_GRAPH_VERSION}/me/assigned_instagram_accounts`)

    assigned_accounts_url.searchParams.set('fields', 'id,name,username')
    assigned_accounts_url.searchParams.set('access_token', user_access_token)

    const assigned_accounts_response = await fetch(assigned_accounts_url)
    const instagram_accounts = await assigned_accounts_response.json()
    
    if (!assigned_accounts_response.ok) {
      throw new Error('Failed to retrieve assigned Instagram accounts from Meta.')
    }

    if (!instagram_accounts.data || !Array.isArray(instagram_accounts.data) || instagram_accounts.data.length === 0) {
      return res.redirect(`${process.env.FRONTEND_URL}/integrations?instagram=not-found`)
    }

    const dynamic_account = instagram_accounts.data[0]
    const profile_url = new URL(`https://graph.facebook.com/${INSTAGRAM_GRAPH_VERSION}/${dynamic_account.id}`)
    profile_url.searchParams.set('fields', 'id,name,username')
    profile_url.searchParams.set('access_token', user_access_token)

    const profile_response = await fetch(profile_url)
    const profile = await profile_response.json()

    if (!profile_response.ok || !profile.id) {
      throw new Error('Failed to retrieve the Instagram profile from Meta.')
    }

    const filter = {
      user_id: decoded.user_id,
      provider: 'instagram',
      provider_account_id: profile.id
    }

    let connection = await Integration.findOne(filter).select('+tokens.access_token')
    if (!connection) {
      connection = new Integration({
        ...filter,
        services: [],
        tokens: {}
      })
    }

    connection.services = [
      ...new Set([
        ...(connection.services || []),
        'instagram'
      ])
    ]

    if (user_access_token)
      connection.set('tokens.access_token', encrypt(user_access_token))
    if (token_response_data.expiry_date)
      connection.set('tokens.expires_at', new Date(token_response_data.expiry_date))

    connection.set('account.display_name', profile.name || dynamic_account.name || '')
    connection.set('account.username', profile.username || dynamic_account.username || '')

    connection.scopes = INSTAGRAM_SCOPES
    connection.status = 'connected'
    connection.connected_at = new Date()

    await connection.save()
    return res.redirect(`${process.env.FRONTEND_URL}/integrations?instagram=connected`)
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Instagram callback failed.',
    })
  }
}

export const get_integrations = async (req, res) => {
  try {
    const user_id = req.user._id
    const integrations = await Integration.find({ user_id, status: 'connected' }).select('-tokens')

    const google_integration = integrations.find(integration => integration.provider === 'google')
    const instagram_integration = integrations.find(integration => integration.provider === 'instagram')

    return res.status(200).json({
      success: true,
      integrations: {
        gmail: {
          connected: google_integration?.services.includes('gmail') || false,
          email: google_integration?.account.email || null,
        },
        calendar: {
          connected: google_integration?.services.includes('calendar') || false,
          email: google_integration?.account.email || null,
        },
        instagram: {
          connected: instagram_integration?.services.includes('instagram') || false,
          username: instagram_integration?.account.username || null,
          display_name: instagram_integration?.account.display_name || null,
        }
      }
    }
    )
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to fetch integrations.',
    })
  }
}

export const disconnect_google = async (req, res) => {
  try {
    const user_id = req.user._id
    const integration = await Integration.findOne({ user_id, provider: 'google' })
    if (!integration) {
      return res.status(404).json({ success: false, message: 'Google integration not found.' })
    }
    await Integration.deleteOne({ _id: integration._id })
    return res.status(200).json({ success: true, message: 'Google integration disconnected successfully.' })
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to disconnect Google integration.',
    })
  }
}

export const disconnect_instagram = async (req, res) => {
  try {
    const user_id = req.user._id
    const integration = await Integration.findOne({ user_id, provider: 'instagram' })
    if (!integration) {
      return res.status(404).json({ success: false, message: 'Instagram integration not found.' })
    }
    await Integration.deleteOne({ _id: integration._id })
    return res.status(200).json({ success: true, message: 'Instagram integration disconnected successfully.' })
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to disconnect Instagram integration.',
    })
  }
}