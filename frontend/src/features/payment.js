import api from "@/lib/api.js"

export const create_order = async (plan) => {
  const {data} = await api.post(`/api/payment/create`, {plan})
  return data
}

export const verify_order = async (body) => {
  // body = {razorpay_order_id, razorpay_payment_id, razorpay_signature}
  const {data} = await api.post(`/api/payment/verify`, body)
  return data
}
