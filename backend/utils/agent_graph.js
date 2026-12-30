import { ChatGroq } from "@langchain/groq"
import { HumanMessage, SystemMessage, ToolMessage } from "@langchain/core/messages"
import { StateGraph, MessagesAnnotation, START, END, interrupt, Command } from '@langchain/langgraph'
import { ToolNode } from '@langchain/langgraph/prebuilt'
import { MongoClient } from "mongodb";
import { MongoDBSaver } from "@langchain/langgraph-checkpoint-mongodb";
import { DynamicStructuredTool } from "@langchain/core/tools";
import { system_prompt } from "./prompts.js";
import dotenv from "dotenv";
import { get_mcp_tools } from "../mcp/langgraph-adapter.js";
import jwt from 'jsonwebtoken'
import { success, z } from "zod";
import { ChatGoogle } from "@langchain/google";
dotenv.config()

const llm = new ChatGroq({
  apiKey: process.env.GROQ_API_KEY,
  model: "openai/gpt-oss-120b",
  temperature: 0.7,
})

const client = new MongoClient(process.env.MONGO_URI);
const checkpointer = new MongoDBSaver({ client, dbName: "chat_graph_db" });

const limit_message_context = (msg, max_chars = 2000) => {
  if (typeof msg.content !== 'string') return msg
  if (msg.content.length <= max_chars) return msg
  return {
    ...msg,
    content: msg.content.slice(0, 2000) + `\n[content truncated]`
  }
}

const make_auth_token = (user_id) => {
  const payload = {}
  const secret = process.env.MCP_JWT_SECRET
  const options = {
    expiresIn: '2m',
    algorithm: 'HS256',
    subject: String(user_id),
    issuer: 'automate-backend',
    audience: 'automate-mcp'
  }
  return jwt.sign(payload, secret, options)
}

const find_mcp_tool = (tools, names) => tools.find(({ name }) => (
  names.includes(name) || names.some(alias => name.endsWith(`_${alias}`))
))

const generate_caption = async (image_url) => {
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
          text: `Analyze this image and generate a catchy social media caption with relevant hashtags. STRICT RULE: Do not include any greetings, introductory text, explanations, or conversational filler (like 'Sure, here is...', 'Here is a caption'). Output ONLY the caption and hashtags.`
        },
        {
          type: 'image_url',
          image_url: `data:${content_type};base64,${base64_image}`
        }
      ]
    })

    const response = await image_analyser.invoke([message])
    return response.content.trim()
  } catch (error) {
    console.error('Instagram caption generation failed:', error)
    throw error
  }
}

export const create_agent_graph = async (agent, user_id) => {
  const available_tools = await get_mcp_tools()
  const selected_tools = new Set(agent.tools || [])

  const final_tools = []
  const web_search_tool = find_mcp_tool(available_tools, ['web_search', 'automate_web_search'])
  if (selected_tools.has('web_search')) {
    if (!web_search_tool) throw new Error('The selected web_search MCP tool is unavailable.')

    final_tools.push(new DynamicStructuredTool({
      name: 'web_search',
      description: 'Search the web for current information, news, tutorials, documentation, and factual questions.',
      schema: z.object({
        query: z.string().describe('The search query')
      }),
      func: async ({ query }) => web_search_tool.invoke({ query })
    }))
  }

  const send_email_tool = find_mcp_tool(available_tools, ['send_email', 'automate_send_email'])
  if (selected_tools.has('gmail_send') || selected_tools.has('send_email')) {
    if (!send_email_tool) throw new Error('The selected send_email MCP tool is unavailable.')

    final_tools.push(new DynamicStructuredTool({
      name: 'send_email',
      description:
      ` Send an email using the authenticated user's connected Gmail account.
        Infer a suitable email subject and body from the user's request.
        If the user says "send an email and say hello":
        - Subject: Hello
        - Body: hello
        Ask for the recipient email only if it is missing and cannot be inferred from the conversation.
        Never ask for authentication tokens, API keys, passwords, or user IDs.
        The application will request explicit approval before sending the email.
      `,
      schema: z.object({
        to: z.string().email().describe('Recipient email address'),
        subject: z.string().trim().min(1).max(255).describe('Email subject'),
        body: z.string().trim().min(1).max(10000).describe('Email body')
      }),
      func: async ({ to, subject, body }) => send_email_tool.invoke({
        auth_token: make_auth_token(user_id),
        to, subject, body
      })
    }))
  }

  const list_emails_tool = find_mcp_tool(available_tools, ['list_emails', 'automate_list_emails'])
  if (selected_tools.has('gmail_read') || selected_tools.has('list_emails')) {
    if (!list_emails_tool) throw new Error('The selected list_emails MCP tool is unavailable.')

    final_tools.push(new DynamicStructuredTool({
      name: 'list_emails',
      description:
      ` Search or list emails from the authenticated user's connected Gmail.

        Examples:
        - Show my latest emails.
        - Show unread emails.
        - Find emails from a specific sender.
        - Find emails about an invoice.

        Use Gmail search syntax:
        - in:inbox
        - is:unread
        - from:someone@example.com
        - subject:invoice
        - newer_than:7d

        Rules:
        - For latest inbox emails, use "in:inbox".
        - For unread emails, use "is:unread".
        - Use maxResults 10 by default.
        - This is read-only and does not require approval.
        - Never invent email results.
      `,
      schema: z.object({
        query: z.string().trim().max(500).default('in:inbox'),
        max_results: z.number().int().min(1).max(25).default(10)
      }),
      func: async ({ query, max_results }) => list_emails_tool.invoke({
        auth_token: make_auth_token(user_id),
        query, max_results
      })
    }))
  }

  const create_calendar_event_tool = find_mcp_tool(available_tools, ['create_calendar_event', 'automate_create_calendar_event'])
  if (selected_tools.has('create_calendar_event') || selected_tools.has('create_event')) {
    if (!create_calendar_event_tool) throw new Error('The selected create_calendar_event_tool MCP tool is unavailable.')

    final_tools.push(new DynamicStructuredTool({
      name: 'create_calendar_event',
      description:
      ` Create an event in the authenticated user's primary Google Calendar.
        Infer the title and description from the user's request.
        Date and time rules:
        - Interpret today, tomorrow, and weekday references using the current date and time supplied in the conversation.
        - Default timezone: Asia/Kolkata.
        - If duration is missing, use 30 minutes.
        - Use ISO 8601 date-time strings with explicit timezone offsets.
        - If an essential meeting time is missing and cannot be inferred, ask the user instead of inventing a time.
        The application requires explicit approval before creating an event.`,
      schema: z.object({
        summary: z.string().trim().min(1).max(255).describe('event title'),
        description: z.string().trim().max(10000).optional().describe('event description'),
        start_time: z.string().trim().min(1).max(255).describe('event start in ISO 8601 with timezone offset'),
        end_time: z.string().trim().min(1).max(255).describe('event end in ISO 8601 with timezone offset'),
        timezone: z.string().trim().min(1).max(255).optional().describe('timezone')
      }),
      func: async ({ summary, description, start_time, end_time, timezone }) =>
        create_calendar_event_tool.invoke({
          auth_token: make_auth_token(user_id),
          summary,
          description,
          start_time,
          end_time,
          timezone
        })
    }))
  }

  const list_calendar_events_tool = find_mcp_tool(available_tools, ['list_calendar_events', 'automate_list_calendar_events'])
  if (selected_tools.has('list_calendar_events')) {
    if (!list_calendar_events_tool) throw new Error('The selected list_calendar_events_tool MCP tool is unavailable.')

    final_tools.push(new DynamicStructuredTool({
      name: 'list_calendar_events',
      description:
      ` Retrieve events from the authenticated user's primary Google Calendar.
        Use the current date and time supplied in the conversation to resolve requests such as today or tomorrow.
        Provide timeMin and timeMax as ISO date-time strings with timezone offsets.
        For today's meetings, use the beginning and end of today in the user's timezone.
        For tomorrow's meetings, use the beginning and end of tomorrow.
        Return a maximum of 10 events by default.
        This tool only reads events; it does not modify them.
      `,
      schema: z.object({
        time_min: z.string().datetime({ offset: true }),
        time_max: z.string().datetime({ offset: true }),
        max_results: z.number().int().min(1).max(25).default(10)
      }),
      func: async ({ time_min, time_max, max_results }) => list_calendar_events_tool.invoke({
        auth_token: make_auth_token(user_id),
        time_min, time_max, max_results
      })
    }))
  }

  const instagram_post_tool = find_mcp_tool(available_tools, ['instagram_post', 'automate_instagram_post'])
  if (selected_tools.has('instagram_post')) {
    if (!instagram_post_tool) throw new Error('The selected instagram_post_tool MCP tool is unavailable.')
    final_tools.push(new DynamicStructuredTool({
      name: 'instagram_post',
      description:
      ` Publish an image to the authenticated user's connected Instagram account.
        Use this tool ONLY when the user explicitly requests an Instagram post or asks to publish an image to Instagram.
        Examples:
        - Post this image on Instagram.
        - Upload this image to my Instagram.
        - Publish this image with a caption.
        Do NOT use this tool when:
        - The user only uploads an image.
        - The user asks what an image contains.
        - The user asks to explain or analyze an image.
        - The user asks to describe an image.
        Requirements:
        - imageUrl must be a public HTTPS URL.
        - Generate a caption if one is not provided.
        - The application requires explicit user approval before publishing.
        - Never claim success unless publishing is confirmed.
      `,
      schema: z.object({
        image_url: z.string().url().refine((url) => url.startsWith('https://')).describe('public https image url from cloudinary'),
        caption: z.string().trim().max(2200).optional().describe('optional instagram caption')
      }),
      func: async ({ image_url, caption }) => instagram_post_tool.invoke({
        auth_token: make_auth_token(user_id),
        image_url, caption: caption || await generate_caption(image_url)
      })
    }))
  }

  const image_analyser_tool = find_mcp_tool(available_tools, ['image_analyser'])
  if (selected_tools.has('image_analyser')) {
    if (!image_analyser_tool) throw new Error('The selected image_analyser MCP tool is unavailable.')

    final_tools.push(new DynamicStructuredTool({
      name: 'image_analyser',
      description: `Analyze an image and answer the user's question about its contents. Use this when the user asks about an image or wants it described. Do not use it to publish images.`,
      schema: z.object({
        image_url: z.string().url().refine((url) => url.startsWith('https://')).describe('Public HTTPS URL of the image'),
        prompt: z.string().trim().max(2200).default('describe this image clearly and accurately.').describe('What to analyze or explain about the image')
      }),
      func: async ({ image_url, prompt }) => image_analyser_tool.invoke({ image_url, prompt })
    }))
  }

  const llm_with_tools = llm.bindTools(final_tools)

  const chat_node = async (state) => {
    const recent_messages = state.messages.slice(-4).map((msg) => limit_message_context(msg))
    const response = await llm_with_tools.invoke(
      [new SystemMessage(system_prompt(agent)), ...recent_messages],
    )
    return { messages: [response] }
  }

  const tool_node = new ToolNode(final_tools)

  const approval_required_tools = new Set(['send_email', 'gmail_send', 'create_calendar_event', 'instagram_post'])
  const action_approval_node = (state) => {
    const messages = state.messages || []
    const last_message = messages[messages.length - 1]
    const tool_calls = last_message?.tool_calls || []

    if (tool_calls.length !== 1 || !approval_required_tools.has(tool_calls[0].name)) {
      return {
        messages: tool_calls.map((call) => new ToolMessage({
          tool_call_id: call.id,
          content: JSON.stringify({
            success: false,
            message: 'Please request one approval-protected action at a time'
          })
        }))
      }
    }

    const action_call = tool_calls[0]
    const args = action_call.args || {}

    if (action_call.name === 'send_email' || action_call.name === 'gmail_send') {
      const { to, subject, body } = args
      if (typeof to !== 'string' || !to.trim() || typeof subject !== 'string' || !subject.trim() || typeof body !== 'string' || !body.trim()) {
        return {
          messages: [
            new ToolMessage({
              tool_call_id: action_call.id,
              content: JSON.stringify({
                success: false,
                message: 'The email draft is incomplete!'
              })
            })
          ]
        }
      }

      const decision = interrupt({ // value
        type: 'email_approval',
        tool_call_id: action_call.id,
        email: { to, subject, body },
        message: 'Review the email and approve/reject sending it.'
      })

      if (decision?.approved !== true) {
        return {
          messages: [
            new ToolMessage({
              tool_call_id: action_call.id,
              content: JSON.stringify({
                success: false,
                rejected: true,
                message: 'Email rejected, No email was sent!'
              })
            })
          ]
        }
      }

      return {}
    }

    if (action_call.name === 'create_calendar_event') {
      const { summary, description, start_time, end_time, timezone } = args
      if (typeof summary !== 'string' || !summary.trim() || !start_time || !end_time) {
        return {
          messages: [
            new ToolMessage({
              tool_call_id: action_call.id,
              content: JSON.stringify({
                success: false,
                message: 'Calender event details are invalid, Please clarify the date and time'
              })
            })
          ]
        }
      }

      const decision = interrupt({
        type: 'create_event_approval',
        tool_call_id: action_call.id,
        event: { summary, description: description || '', start_time, end_time, timezone },
        message: 'Review the event and approve/reject scheduling it.'
      })

      if (decision?.approved !== true) {
        return {
          messages: [
            new ToolMessage({
              tool_call_id: action_call.id,
              content: JSON.stringify({
                success: false,
                rejected: true,
                message: 'Create event rejected, No email was sent!'
              })
            })
          ]
        }
      }

      return {}
    }

    if (action_call.name === 'instagram_post') {
      const { image_url, caption } = args
      if (typeof image_url !== 'string' || !image_url.trim() || typeof caption !== 'string' || !caption.trim()) {
        return {
          messages: [
            new ToolMessage({
              tool_call_id: action_call.id,
              content: JSON.stringify({
                success: false,
                message: 'Invalid instagram post details, Please provide a public https image url'
              })
            })
          ]
        }
      }

      const decision = interrupt({
        type: 'instagram_post_approval',
        tool_call_id: action_call.id,
        post: { image_url, caption },
        message: 'Review the caption and content and approve/reject posting it.'
      })

      if (decision?.approved !== true) {
        return {
          messages: [
            new ToolMessage({
              tool_call_id: action_call.id,
              content: JSON.stringify({
                success: false,
                rejected: true,
                message: 'Post rejected, No content was posted!'
              })
            })
          ]
        }
      }

      return {}
    }

  }

  const route_after_chat = (state) => {
    const last_message = state.messages[state.messages.length - 1]
    if (!last_message.tool_calls?.length) return END
    const approval_required = last_message.tool_calls.some(tool_call => (
      approval_required_tools.has(tool_call.name)
    ))

    return approval_required ? 'action_approval_node' : 'tool_node'
  }

  const route_after_approval = (state) => {
    const messages = state.messages || []
    const last_message = messages[messages.length - 1]
    if (last_message instanceof ToolMessage) return 'chat_node'
    else return 'tool_node'
  }


  const workflow = new StateGraph(MessagesAnnotation)
    .addNode('chat_node', chat_node)
    .addNode('tool_node', tool_node)
    .addNode('action_approval_node', action_approval_node)
    .addEdge(START, 'chat_node')
    .addConditionalEdges('chat_node', route_after_chat)
    .addEdge('tool_node', 'chat_node')
    .addConditionalEdges('action_approval_node', route_after_approval)

  const agent_graph = workflow.compile({ checkpointer })
  return agent_graph
}

export const resume_agent_graph = async ({ agent, thread_id, user_id, approved }) => {
  // what happens after interrupt agent_graph pauses this function helps to resumes after user approval.
  if (!thread_id) throw new Error('thread_id is required')
  if (!user_id) throw new Error('authenticated user_id is required')
  if (typeof approved !== 'boolean') throw new Error('approved must be true or false')

  const graph = await create_agent_graph(agent, user_id)
  const result = await graph.invoke(
    new Command({ resume: { approved } }),
    { configurable: { thread_id }, recursionLimit: 10 }
  )

  const last_message = result.messages[result.messages.length - 1].content
  return {
    ai_response: last_message,
    interrupted: Boolean(result.__interrupt__?.length),
    interrupts: (result.__interrupt__ || []).map((item) => ({
      id: item.id,
      value: item.value
    }))
  }
}