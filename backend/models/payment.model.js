import mongoose from "mongoose";

const payment_schema = new mongoose.Schema({
  user_id: {
    type: mongoose.Schema.Types.ObjectId,
    reference: 'User',
    required: true
  },
  plan: {type: String, enum: ['pro', 'team'], required: true},
  credits: {type: Number, required: true, min: 1},
  amount: {type: Number, required: true, min: 1},
  razorpay_order_id: { type: String, required: true, unique: true },
  razorpay_payment_id: { type: String, unique: true, sparse: true },
  currency: {type: String, default: 'INR'},
  status: {type: String, enum: ['created', 'paid', 'failed'], default: 'created'}
}, { timestamps: true })

const Payment = mongoose.model('Payment', payment_schema)
export default Payment