import express from 'express'
import protect from '../middleware/protect.js'
import { connect_google, connect_instagram, disconnect_google, disconnect_instagram, get_integrations, google_callback, instagram_callback } from '../controllers/integrations.controller.js'

const integration_router = express.Router()

integration_router.get('/google/connect', protect, connect_google)
integration_router.get('/google/disconnect', protect, disconnect_google)
integration_router.get('/google/callback', google_callback)

integration_router.get('/instagram/connect', protect, connect_instagram)
integration_router.get('/instagram/disconnect', protect, disconnect_instagram)
integration_router.get('/instagram/callback', instagram_callback)

integration_router.get('/get-all', protect, get_integrations)

export default integration_router