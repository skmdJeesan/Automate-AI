import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio, StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { success, z } from "zod";
import { TavilySearch } from "@langchain/tavily";
import dotenv from 'dotenv'
import jwt from 'jsonwebtoken'
import connect_db from "../config/db.js";
import {decrypt} from "../config/encrypt-decrypt.js";
import Integration from "../models/integration.model.js";
import { google } from "googleapis";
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

  if(!integration || !integration.tokens || !integration.tokens.refresh_token) {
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

      if(end <= start) {
        return {
          content: [{
            type: 'text',
            text: 'The event end time must be greater than event start time.'
          }]
        }
      }

      if(start <= new Date()) {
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

const main = async () => {
  const transport = new StdioServerTransport()
  await server.connect(transport)
  console.error(`mcp server started successfully`)
}

main().catch((error) => {
  console.error(`mcp server error: ${error}`)
  process.exit(1)
})