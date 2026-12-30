import express from 'express'
import protect from '../middleware/protect.js'
import { create_order, verify_order } from '../controllers/payment.controller.js'

const payment_router = express.Router()

payment_router.post('/create', protect, create_order)
payment_router.post('/verify', protect, verify_order)

export default payment_router