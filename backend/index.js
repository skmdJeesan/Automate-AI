import express from 'express'
import dotenv from 'dotenv'
import connect_db from './config/db.js'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import auth_router from './routers/auth.route.js'
import agent_router from './routers/agent.route.js'
import chat_router from './routers/chat.route.js'
import integration_router from './routers/integration.route.js'
import payment_router from './routers/payment.route.js'

dotenv.config()
const port = process.env.PORT || 7000

const app = express()

// middlewares
app.use(express.json())
app.use(cookieParser())
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}))

app.use('/api/auth', auth_router)
app.use('/api/agent', agent_router)
app.use('/api/chat', chat_router)
app.use('/api/integrations', integration_router)
app.use('/api/payment', payment_router)

// health check
app.get('/', async (req, res) => {
  res.send('hello, world:)')
})

app.listen(port, async () => {
  await connect_db()
  console.log(`server is running at port: ${port}`)
})