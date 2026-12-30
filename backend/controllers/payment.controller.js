import { createHmac, timingSafeEqual } from "node:crypto"
import razorpay from "../config/razorpay.js"
import Payment from "../models/payment.model.js"
import User from "../models/user.model.js"

const Plans = {
  pro: {name: 'Pro', amount: 9900, credits: 500},
  team: {name: 'Team', amount: 29900, credits: 1000},
}

export const create_order = async (req, res) => {
  try {
    const user_id = req.user._id
    if(!user_id) {
      return res.status(400).json({
        message: 'user ID is required.'
      })
    }

    const {plan} = req.body
    const selected_plan = Plans[plan]

    if(!selected_plan) {
      return res.status(400).json({
        message: 'plan not found.'
      })
    }

    const order = await razorpay.orders.create({
      amount: selected_plan.amount,
      currency: 'INR',
      receipt: `receipt-${Date.now()}`,
      notes: {user_id, plan}
    })

    await Payment.create({
      user_id, plan,
      credits: selected_plan.credits,
      amount: selected_plan.amount,
      razorpay_order_id: order.id,
      currency: selected_plan.currency,
      status: 'created'
    })

    return res.status(200).json({
      message: 'subscription ordered successfully!',
      order: {id: order.id, amount: order.amount, currency: order.currency},
      plan: {name: selected_plan.name, credits: selected_plan.credits},
      key_id: process.env.RAZORPAY_KEY_ID
    })
  } catch (error) {
    return res.status(500).json({
      message: `payment error: ${error}`
    })
  }
}

export const verify_order = async (req, res) => {
  try {
    const user_id = req.user?._id
    if (!user_id) {
      return res.status(401).json({ message: 'Authentication is required.' })
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {}
    if (
      typeof razorpay_order_id !== 'string' ||
      typeof razorpay_payment_id !== 'string' ||
      typeof razorpay_signature !== 'string' ||
      !razorpay_order_id.trim() ||
      !razorpay_payment_id.trim() ||
      !/^[a-f\d]{64}$/i.test(razorpay_signature)
    ) {
      return res.status(400).json({ message: 'Invalid payment verification details.' })
    }

    const secret = process.env.RAZORPAY_KEY_SECRET
    if (!secret) {
      throw new Error('RAZORPAY_KEY_SECRET is not configured.')
    }

    const expected_signature = createHmac('sha256', secret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest()
    const received_signature = Buffer.from(razorpay_signature, 'hex')

    if (!timingSafeEqual(expected_signature, received_signature)) {
      return res.status(400).json({ message: 'Payment signature verification failed.' })
    }

    const session = await Payment.startSession()
    let verification_result = { status: 'not_found' }

    try {
      await session.withTransaction(async () => {
        const payment = await Payment.findOneAndUpdate(
          { razorpay_order_id, user_id, status: 'created' },
          {
            $set: {
              razorpay_payment_id,
              status: 'paid'
            }
          },
          { new: true, session }
        )

        if (!payment) {
          const existing_payment = await Payment.findOne({ razorpay_order_id, user_id }).session(session)
          verification_result = existing_payment?.status === 'paid' &&
            existing_payment.razorpay_payment_id === razorpay_payment_id
            ? { status: 'already_paid' }
            : { status: 'not_found' }
          return
        }

        const user_update = await User.updateOne(
          { _id: user_id },
          { $inc: { credits: payment.credits } },
          { session }
        )
        if (user_update.matchedCount !== 1) {
          throw new Error('Could not find the user to credit the verified payment.')
        }

        verification_result = { status: 'paid', credits: payment.credits }
      })
    } finally {
      await session.endSession()
    }

    if (verification_result.status === 'not_found') {
      return res.status(404).json({ message: 'No pending payment was found for this order.' })
    }

    return res.status(200).json({
      message: verification_result.status === 'already_paid'
        ? 'Payment was already verified.'
        : 'Payment verified successfully.',
      ...(verification_result.status === 'paid' && { credits_added: verification_result.credits })
    })
  } catch (error) {
    console.error('Payment verification failed:', error)
    return res.status(500).json({ message: 'Payment verification failed.' })
  }
}