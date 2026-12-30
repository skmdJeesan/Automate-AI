import { HumanMessage } from "@langchain/core/messages"
import chat_graph from "../utils/chat_graph.js"
import Agent from "../models/agent.model.js"
import { create_agent_graph, resume_agent_graph } from "../utils/agent_graph.js"
import { deduct_credits } from "../utils/deduct_credits.js"

export const chat = async (req, res) => {
  try {
    const { message } = req.body
    if (typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({
        message: `message must be a non-empty string.`
      })
    }

    const thread_id = `temporary:${req.user._id}`
    // why thread_id is required? - for memory related work!
    const data = await chat_graph.invoke(
      { messages: [new HumanMessage(message.trim())] },
      { configurable: { thread_id } }
    )

    await deduct_credits({user_id: req.user._id, credits: 1})

    const last_message = data.messages[data.messages.length - 1].content
    return res.status(200).json({
      ai_response: last_message
    })
  } catch (error) {
    return res.status(500).json({
      message: `chat error: ${error}`
    })
  }
}

export const agent_chat = async (req, res) => {
  try {
    const { message, agent } = req.body
    if (typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({
        message: `message must be a non-empty string.`
      })
    }

    const agent_exist = await Agent.findOne({name: agent})
    if(!agent_exist) {
      return res.status(400).json({
        message: `agent does not exist!`
      })
    }

    const thread_id = `agent:${agent_exist._id}:${req.user._id}`
    // why thread_id is required? - for memory related work!

    const agent_graph = await create_agent_graph(agent_exist, req.user._id)
    const data = await agent_graph.invoke(
      { messages: [new HumanMessage(message.trim())] },
      { configurable: { thread_id }, recursionLimit: 5 }
    )

    await deduct_credits({user_id: req.user._id, credits: 5})

    const last_message = data.messages[data.messages.length - 1].content
    return res.status(200).json({
      ai_response: last_message,
      interrupted: Boolean(data.__interrupt__?.length),
      interrupts: (data.__interrupt__ || []).map((item) => ({
        id: item.id,
        value: item.value
      }))
    })
  } catch (error) {
    return res.status(500).json({
      message: `agent chat error: ${error}`
    })
  }
}

export const approve_tool = async (req, res) => {
  try {
    const { agent, approved } = req.body
    const user_id = req.user._id

    const agent_exist = await Agent.findOne({name: agent})
    if(!agent_exist) {
      return res.status(400).json({
        message: `agent does not exist!`
      })
    }

    const thread_id = `agent:${agent_exist._id}:${req.user._id}`
    const result = await resume_agent_graph({agent: agent_exist, thread_id, user_id, approved})

    await deduct_credits({user_id: req.user._id, credits: 5})
    return res.status(200).json(result)
  } catch (error) {
    return res.status(500).json({
      message: `tool approval error: ${error}`
    })
  }
}