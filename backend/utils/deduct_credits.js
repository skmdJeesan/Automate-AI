import User from '../models/user.model.js'
export const deduct_credits = async ({user_id, credits}) => {
  // based on your prompt message we will deduct some credits
  if(!user_id) throw new Error('user ID is required')
  if(credits <= 0 || !Number.isInteger(credits)) throw new Error('credits must be a positive integer')
  
  const user = await User.findOneAndUpdate(
    { _id: user_id, credits: {$gte: credits} }, // find, gte - greater than or equal
    {$inc: {credits: -credits}}, // update
    { returnDocument: 'after', runValidators: true}
  )

  if(!user) {
    const user_exist = await User.exist({_id: user_id})
    if(!user_exist) throw new Error('user not found')
    throw new Error('Insufficient Credits')
  }

  return {
    success: true,
    credits_reducted: credits,
    remaining_credits: user.credits
  }

}