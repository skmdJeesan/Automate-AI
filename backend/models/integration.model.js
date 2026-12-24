import mongoose from 'mongoose'

const integration_schema = new mongoose.Schema({
  user_id: {
    type: mongoose.Schema.Types.ObjectId,
    reference: 'User',
    required: true
  },
  provider: {
    type: String, required: true,
    enum: ['google', 'instagram']
  },
  services: [
    {
      type: String,
      enum: ['gmail', 'calendar', 'instagram']
    }
  ],
  provider_account_id: {type: String, required: true},
  account: {
    email: {type: String, lowercase: true, trim: true},
    username: {type: String, trim: true},
    display_name: {type: String, trim: true}
  },
  tokens: {
    access_token: {type: String, select: false},
    refresh_token: {type: String, select: false},
    expires_at: {type: Date}
  },
  scopes: [{type: String}],
  status: {
    type: String,
    enum: ['connected', 'expired', 'revoked', 'error'],
    default: 'connected'
  },
  connected_at: {type: Date, default: Date.now},
  last_used_at: {type: Date, default: null},
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  }
}, {timestamps: true})

const Integration = mongoose.model('Integration', integration_schema)
export default Integration
