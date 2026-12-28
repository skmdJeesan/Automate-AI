import { ChatGroq } from "@langchain/groq"
import { SystemMessage } from "@langchain/core/messages"
import { StateGraph, MessagesAnnotation, START, END } from '@langchain/langgraph'
import { ToolNode } from '@langchain/langgraph/prebuilt'
import { MongoClient } from "mongodb";
import { MongoDBSaver } from "@langchain/langgraph-checkpoint-mongodb";
import { DynamicStructuredTool } from "@langchain/core/tools";
import { system_prompt } from "./prompts.js";
import dotenv from "dotenv";
import { get_mcp_tools } from "../mcp/langgraph-adapter.js";
import jwt from 'jsonwebtoken'
import { z } from "zod";
dotenv.config()

const llm = new ChatGroq({
  apiKey: process.env.GROQ_API_KEY,
  model: "openai/gpt-oss-120b",
  temperature: 0.7,
})

const client = new MongoClient(process.env.MONGO_URI);
const checkpointer = new MongoDBSaver({ client, dbName: "chat_graph_db" });

const limit_message_context = (msg, max_chars = 4000) => {
  if (typeof msg.content !== 'string') return msg
  if (msg.content.length <= max_chars) return msg
  return {
    ...msg,
    content: msg.content.slice(0, 4000) + `\n[content truncated]`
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
      `Send an email using the authenticated user's connected Gmail account.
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

  const llm_with_tools = llm.bindTools(final_tools)

  const chat_node = async (state) => {
    const recent_messages = state.messages.slice(-4).map((msg) => limit_message_context(msg))
    const response = await llm_with_tools.invoke(
      [new SystemMessage(system_prompt(agent)), ...recent_messages],
    )
    return { messages: [response] }
  }

  const approval_required_tools = new Set(['send_email', 'gmail_send', 'create_calender_event', 'publish_insta_image'])
  const tool_node = new ToolNode(final_tools)
  const action_approval_node = () => { }

  const route_after_chat = (state) => {
    const last_message = state.messages[state.messages.length - 1]
    if (!last_message.tool_calls?.length) return END
    const approval_required = last_message.tool_calls.some(tool_call => (
      approval_required_tools.has(tool_call.name)
    ))

    return approval_required ? 'action_approval_node' : 'tool_node'
  }

  // const route_after_approval = (state) => {

  // }


  const workflow = new StateGraph(MessagesAnnotation)
    .addNode('chat_node', chat_node)
    .addNode('tool_node', tool_node)
    .addNode('action_approval_node', action_approval_node)
    .addEdge(START, 'chat_node')
    .addConditionalEdges('chat_node', route_after_chat)
    .addEdge('tool_node', 'chat_node')
  // .addConditionalEdges('action_approval_node', route_after_approval)

  const agent_graph = workflow.compile({ checkpointer })
  return agent_graph
}