import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio, StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { success, z } from "zod";
import axios from 'axios'
import { TavilySearch } from "@langchain/tavily";
import dotenv from 'dotenv'
import jwt from 'jsonwebtoken'
import connect_db from "../config/db.js";
import { decrypt } from "../config/encrypt-decrypt.js";
import Integration from "../models/integration.model.js";
import { google } from "googleapis";
import { ChatGoogle } from "@langchain/google";
import { HumanMessage } from "@langchain/core/messages";
dotenv.config()

const server = new McpServer({
  name: 'automate-ai-mcp-server',
  version: '1.0.0'
})

const tavily_search_tool = process.env.TAVILY_API_KEY
  ? new TavilySearch({
    maxResults: 5,
    topic: "general",
  })
  : null

// web-search
server.registerTool(
  'web_search',
  {
    description: 'search the web for current information, tutorial and news',
    inputSchema: z.object({ query: z.string() })
  },
  async ({ query }) => {
    if (!tavily_search_tool) {
      return {
        content: [{ type: 'text', text: 'Web search is unavailable because TAVILY_API_KEY is not configured.' }]
      }
    }

    try {
      const results = await tavily_search_tool.invoke({ query })
      const text = typeof results === 'string' ? results : JSON.stringify(results)
      return { content: [{ type: 'text', text }] }
    } catch (error) {
      console.error('web search failed:', error)
      return {
        content: [{ type: 'text', text: 'Web search failed. The search provider returned an error; no results are available.' }]
      }
    }
  }
)

const verify_auth_token = (auth_token) => {
  try {
    const decoded = jwt.verify(auth_token, process.env.MCP_JWT_SECRET, {
      algorithms: ['HS256'],
      issuer: 'automate-backend',
      audience: 'automate-mcp'
    })
    // decoded will contain the payload, including user_id
    return decoded.sub
  }
  catch (error) {
    console.error('auth token verification failed:', error)
    return null
  }
}

const get_google_oauth_client = async (user_id, required_service) => {
  await connect_db()
  const integration = await Integration.findOne({
    user_id, provider: 'google',
    services: { $in: [required_service] },
    status: 'connected'
  }).select('+tokens.refresh_token')

  if (!integration || !integration.tokens || !integration.tokens.refresh_token) {
    throw new Error('Google integration not found or missing refresh token')
  }

  const refresh_token = decrypt(integration?.tokens?.refresh_token)
  const oauth_client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  )
  oauth_client.setCredentials({ refresh_token })
  return { oauth_client, integration }
}

// send-email
server.registerTool(
  'send_email',
  {
    description: `send an email through the authenticated user's connected gmail account to a recipient with a subject and body. Only execute after user approval.`,
    inputSchema: z.object({
      auth_token: z.string().trim().min(1),
      to: z.email(),
      subject: z.string().trim().min(1).max(255),
      body: z.string().trim().min(1).max(10000)
    })
  },
  async ({ auth_token, to, subject, body }) => {
    try {
      const user_id = verify_auth_token(auth_token)
      const { oauth_client, integration } = await get_google_oauth_client(user_id, 'gmail')
      const gmail = google.gmail({
        version: 'v1',
        auth: oauth_client
      })

      const base64_subject = Buffer.from(subject, 'utf-8').toString('base64')
      const base64_body = Buffer.from(body, 'utf-8').toString('base64')
      const encoded_subject = `=?UTF-8?B?${base64_subject}?=`

      const email_lines = [
        `to: ${to}`,
        `subject: ${encoded_subject}`,
        'content-type: text/html; charset=utf-8',
        'MIME-Version: 1.0',
        'content-transfer-encoding: base64',
        '',
        base64_body
      ]

      const raw_email = email_lines.join('\r\n')
      const encoded_email =
        Buffer.from(raw_email, 'utf-8').toString('base64url').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

      let response
      try {
        response = await gmail.users.messages.send({
          userId: 'me',
          requestBody: {
            raw: encoded_email
          }
        })
      } catch (error) {
        if (error?.response?.data?.error === 'invalid_grant') {
          integration.status = 'expired'
          await integration.save()
          return {
            content: [{
              type: 'text',
              text: 'Google authorization has expired or been revoked. Reconnect Google in Integrations, then try sending the email again. No email was sent.'
            }]
          }
        }

        if (
          error?.response?.status === 403 &&
          /insufficient authentication scopes/i.test(error.message || '')
        ) {
          return {
            content: [{
              type: 'text',
              text: 'Google authorization does not include permission to send Gmail messages. Update Google permissions in Integrations, then try again. No email was sent.'
            }]
          }
        }

        throw error
      }

      return {
        content: [{
          type: 'text',
          text: `Email sent successfully to ${to}. Message ID: ${response.data.id}`
        }]
      }

    } catch (error) {
      console.error('send email failed:', error)
      return {
        content: [{
          type: 'text',
          text: 'Send email failed. The email provider returned an error; no email was sent.'
        }]
      }
    }
  }
)

const getHeader = (headers, name) => {
  const header = headers.find((item) => item.name?.toLowerCase() === name.toLowerCase())
  return header?.value
}

// list-emails
server.registerTool(
  'list_emails',
  {
    description: `List or searchemail from the authenticated user's connected gmail account.`,
    inputSchema: z.object({
      auth_token: z.string().trim().min(1),
      query: z.string().trim().max(500).default('in:inbox'),
      max_results: z.number().int().min(1).max(25).default(10)
    })
  },
  async ({ auth_token, query, max_results }) => {
    try {
      const user_id = verify_auth_token(auth_token)
      const { oauth_client, integration } = await get_google_oauth_client(user_id, 'gmail')
      const gmail = google.gmail({
        version: 'v1',
        auth: oauth_client
      })

      const list_response = await gmail.users.messages.list({
        userId: 'me', q: query, maxResults: max_results
      })

      const messages_ref = list_response.data.messages || []
      const emails = await Promise.all(
        messages_ref.map(async (ref) => {
          const response = await gmail.users.messages.get({
            id: ref.id, userId: 'me', format: 'metadata',
            metadataHeaders: ['From', 'To', 'Subject', 'Date']
          })
          const message = response?.data
          const headers = message?.payload?.headers || []
          return {
            id: message.id,
            thread_id: message.threadId,
            from: getHeader(headers, 'From'),
            to: getHeader(headers, 'To'),
            subject: getHeader(headers, 'Subject') || "(No Subject)",
            date: getHeader(headers, 'Date'),
            snippet: message.snippet,
            unread: (message.labelIds || []).includes('UNREAD'),
          }
        })
      )

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            success: true,
            query, count: emails.length,
            next_page_token: list_response.data.nextPageToken || null,
            emails
          })
        }]
      }

    } catch (error) {
      console.error('list email failed:', error)
      return {
        content: [{
          type: 'text',
          text: 'Could not list Gmail messages. Check that Gmail is connected and authorized; no messages were retrieved.'
        }]
      }
    }
  }
)

// create-event
server.registerTool(
  'create_calendar_event',
  {
    description: `Create a calendar event in the authenticated user's connected Google Calendar account. Only execute after user approval.`,
    inputSchema: z.object({
      auth_token: z.string().trim().min(1),
      summary: z.string().trim().min(1).max(255),
      description: z.string().trim().max(10000).optional(),
      start_time: z.string().trim().min(1).max(255),
      end_time: z.string().trim().min(1).max(255),
      timezone: z.string().trim().min(1).max(255).optional()
    })
  },
  async ({ auth_token, summary, description, start_time, end_time, timezone }) => {
    try {
      const user_id = verify_auth_token(auth_token)
      const { oauth_client, integration } = await get_google_oauth_client(user_id, 'calendar')
      const calendar = google.calendar({
        version: 'v3',
        auth: oauth_client
      })

      const start = new Date(start_time).toISOString()
      const end = new Date(end_time).toISOString()

      if (end <= start) {
        return {
          content: [{
            type: 'text',
            text: 'The event end time must be greater than event start time.'
          }]
        }
      }

      if (start <= new Date()) {
        return {
          content: [{
            type: 'text',
            text: 'The event start time must be in future.'
          }]
        }
      }

      const event = {
        summary,
        description: (description || ''),
        start: {
          dateTime: start,
          timeZone: timezone || 'Asia/Kolkata'
        },
        end: {
          dateTime: end,
          timeZone: timezone || 'Asia/Kolkata'
        }
      }

      let response
      try {
        response = await calendar.events.insert({
          calendarId: 'primary',
          requestBody: event
        })
      } catch (error) {
        if (error?.response?.data?.error === 'invalid_grant') {
          integration.status = 'expired'
          await integration.save()
          return {
            content: [{
              type: 'text',
              text: 'Google authorization has expired or been revoked. Reconnect Google in Integrations, then try creating the calendar event again. No event was created.'
            }]
          }
        }
        throw error
      }

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            success: true,
            message: 'Calendar event created successfully.',
            event: {
              id: response.data.id,
              summary: response.data.summary,
              start: response.data.start,
              end: response.data.end,
              htmlLink: response.data.htmlLink
            }
          })
        }]
      }
    } catch (error) {
      console.error('calendar event creation failed:', error)
      return {
        content: [{
          type: 'text',
          text: 'Calendar event creation failed. Check that Google Calendar is connected and the event time is valid. No event was created.'
        }]
      }
    }
  }
)

// list-events
server.registerTool(
  'list_calendar_events',
  {
    description: `list or retrieve all calendar events from the authenticated user's connected Google Calendar account.`,
    inputSchema: z.object({
      auth_token: z.string().trim().min(1),
      time_min: z.string().datetime({ offset: true }),
      time_max: z.string().datetime({ offset: true }),
      max_results: z.number().int().min(1).max(25).default(10)
    })
  },
  async ({ auth_token, time_min, time_max, max_results }) => {
    try {
      const user_id = verify_auth_token(auth_token)
      const { oauth_client, integration } = await get_google_oauth_client(user_id, 'calendar')
      const calendar = google.calendar({
        version: 'v3',
        auth: oauth_client
      })

      const start = new Date(time_min).toISOString()
      const end = new Date(time_max).toISOString()

      if (end <= start) {
        return {
          content: [{
            type: 'text',
            text: 'The event end time must be greater than event start time.'
          }]
        }
      }

      const response = await calendar.events.list({
        calendarId: 'primary',
        timeMin: start,
        timeMax: end,
        maxResults: max_results,
        singleEvents: true,
        orderBy: 'startTime'
      })

      const events = (response.data.items || []).map((event) => ({
        id: event.id,
        summary: event.summary || 'no event title',
        description: event.description,
        start: event.start?.dateTime || event.start?.date || null,
        end: event.end?.dateTime || event.end?.date || null,
        htmlLink: event.htmlLink || null,
        status: event.status
      }))

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            success: true,
            count: events.length,
            events
          })
        }]
      }
    } catch (error) {
      console.error('calendar event listing failed:', error)
      return {
        content: [{
          type: 'text',
          text: 'calendar event listing failed.'
        }]
      }
    }
  }
)

// instagram-post
server.registerTool(
  'instagram_post',
  {
    description:
      ` Publish an image to the authenticated user's connected Instagram account.
      Use this tool ONLY when the user explicitly requests an Instagram post or asks to publish an image to Instagram.
      Supported image formats:
      - Meta's image publishing API accepts JPEG images only.
      - Convert PNG, WEBP, or BMP images to JPEG before publishing; do not warn users about the original format if conversion is available.
      Requirements:
      - imageUrl must be a public HTTPS URL.
      - Generate a caption if one is not provided.
      - The application requires explicit user approval before publishing.
    `,
    inputSchema: z.object({
      auth_token: z.string().trim().min(1),
      image_url: z.string().url().refine((url) => url.startsWith('https://')),
      caption: z.string().trim().max(2200).optional()
    })
  },
  async ({ auth_token, image_url, caption }) => {
    try {
      const user_id = verify_auth_token(auth_token)
      await connect_db()
      const integration = await Integration.findOne({
        user_id, provider: 'instagram',
        services: { $in: ['instagram'] },
        status: 'connected',
      }).select('+tokens.access_token provider_account_id account.username tokens.expires_at')

      if (!integration.tokens.access_token || !integration.provider_account_id) {
        throw new Error(`Instagram is not connected ot it's access token is unavailable.`)
      }

      const access_token = decrypt(integration?.tokens?.access_token)
      const graph_version = process.env.INSTAGRAM_GRAPH_VERSION || 'v23.0'
      const graph_url = `https://graph.facebook.com/${graph_version}`

      let final_image_url = image_url
      if (final_image_url.includes('://cloudinary.com') && final_image_url.endsWith('.webp')) {
        final_image_url.replace(/\.webp$/, '.jpg')
      }

      const response = await axios.post(`${graph_url}/${integration.provider_account_id}/media`, null, {
        params: { image_url: final_image_url, caption: caption || '', access_token },
        timeout: 1500
      })

      // console.log(`insta response: ${response}`)
      const creation_id = response.data?.id
      if (!creation_id) {
        return {
          isError: true,
          content: [{
            type: 'text',
            text: 'Failed to create media container ID from meta'
          }]
        }
      }

      let is_ready = false
      for (let i = 0; i < 10; i++) {
        const status_response = await axios.get(`${graph_url}/${creation_id}`, {
          params: { fields: 'status_code', access_token },
          timeout: 10000
        })
        const status_code = status_response?.data?.status_code
        if (status_code === 'FINISHED') {
          is_ready = true
          break
        }
        if (status_code === 'ERROR' || status_code === 'EXPIRED') {
          throw new Error(`Instagram media processing failed with status ${status_code}.`)
        }
        await new Promise((delay) => setTimeout(delay, 3000))
      }

      if (!is_ready) {
        return {
          content: [{
            type: 'text',
            text: 'Instagram media processing timeout.'
          }]
        }
      }

      const publish_response = await axios.post(`${graph_url}/${integration.provider_account_id}/media_publish`, null, {
        params: { creation_id, access_token }
      })

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            success: true,
            media_id: publish_response.data?.id,
            caption
          })
        }]
      }
    } catch (error) {
      console.error('Instagram publishing failed:', error?.response?.data || error.message)
      return {
        content: [{
          type: 'text',
          text: `Instagram publishing failed: ${error?.response?.data?.error?.message || error.message || 'Unknown error.'}`
        }]
      }
    }
  }
)

// image-analyser
server.registerTool(
  'image_analyser',
  {
    description: 
    ` Analyze an image using this tool.
      Use this tool whenever the user uploads or provides an image and asks a question about it, or simply wants to know what the image contains.
      Examples:
      - What is in this image?
      - Describe this image.
      - Explain this screenshot.
      - Read the text in this image.
      - Explain this code screenshot.
      IMPORTANT:
      - Analyze the image and answer the user's question.
      - If the user only uploads an image without a question, describe the image and its important visible details.
      - Never suggest publishing the image to Instagram unless the user explicitly asks to publish or post it.
      - This tool only analyzes images. It never publishes them.
    `,
    inputSchema: z.object({
      image_url: z.string().url().refine((url) => url.startsWith('https://')),
      prompt: z.string().trim().max(2200).default('describe this image clearly and accurately.')
    })
  },
  async ({ image_url, prompt }) => {
    try {
      const image_response = await fetch(image_url)
      if (!image_response.ok) {
        throw new Error(`failed to fetch image. status: ${image_response.status}`)
      }
      const array_buffer = await image_response.arrayBuffer()
      const base64_image = Buffer.from(array_buffer).toString('base64')

      const content_type = image_response.headers.get('content-type')

      const image_analyser = new ChatGoogle({
        apiKey: process.env.GOOGLE_API_KEY,
        model: "gemini-4-hydrogen",
        maxRetries: 2
      });

      const message = new HumanMessage({
        content: [
          {
            type: 'text',
            text: `${prompt}, describe this image clearly and accurately.`
          },
          {
            type: 'image_url',
            image_url: `data:${content_type};base64,${base64_image}`
          }
        ]
      })

      const response = await image_analyser.invoke([message])
      // return response.content.trim()
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              success: true,
              result: response.content
            })
          }
        ]
      }
    } catch (error) {
      console.error('Instagram caption generation failed:', error)
      return {
        content: [
          {
            type: 'text',
            text: `image analysis failed ${error}`
          }
        ]
      }
    }
  }
)

const main = async () => {
  const transport = new StdioServerTransport()
  await server.connect(transport)
  console.error(`mcp server started successfully`)
}

main().catch((error) => {
  console.error(`mcp server error: ${error}`)
  process.exit(1)
})