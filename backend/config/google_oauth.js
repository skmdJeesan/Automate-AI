import {google} from 'googleapis'

export const google_oauth_client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_REDIRECT_URI
);

const gmail_send_scope = 'https://www.googleapis.com/auth/gmail.send'

// generate a url that asks permissions for Gmail and Google Calendar scopes
export const scopes = [
  'openid', 'email', 'profile',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
  gmail_send_scope,
  'https://www.googleapis.com/auth/gmail.readonly',
];
