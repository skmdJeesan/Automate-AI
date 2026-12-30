import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card'
import { connect_google, connect_instagram, disconnect_google, disconnect_instagram, get_all_integrations } from '@/features/integration.js'
import { Separator } from '@base-ui/react/separator'
import { ArrowLeft, ArrowUpRight, Check, Unplug, Workflow } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { LuCalendarDays, LuInstagram, LuMail } from 'react-icons/lu'
import { Link } from 'react-router-dom'

const gradient_bg = 'radial-gradient(ellipse 80% 60% at 50% 0%, #2b2f3a 0%, #191b21 55%, #121317 100%)'
const integration_list = [
  {
    id: 'gmail', name: 'Gmail',
    description: 'Send and receive emails directly from Automate AI.',
    icon: LuMail, provider: 'google'
  },
  {
    id: 'calendar', name: 'Google Calendar',
    description: 'Manage your schedule and events with ease.',
    icon: LuCalendarDays, provider: 'google'
  },
  {
    id: 'instagram', name: 'Instagram',
    description: 'Share your moments and stories with the world.',
    icon: LuInstagram, provider: 'instagram'
  }
]

const Integration = () => {
  const [error, setError] = useState('')
  const [connecting, setConnecting] = useState(null)
  const [disconnecting, setDisconnecting] = useState(null)
  const [success, setSuccess] = useState('')
  const [integrations, setIntegrations] = useState({})

  useEffect(() => {
    const fetchConnectedIntegrations = async () => {
      const data = await get_all_integrations()
      console.log('Fetched integrations:', data)
      setIntegrations(data.integrations || {})
    }
    fetchConnectedIntegrations()
  }, [connecting, disconnecting])

  const hanndleConnect = async (id, provider) => {
    setConnecting(id)
    setError('')
    setSuccess('')
    if (provider === 'google') {
      const data = await connect_google()
      if (!data?.url) throw new Error('No Google Authorization URL returned from the API')
      if (data.success === false) {
        setError(data.response.data.message || 'Failed to connect Google Integration')
        setConnecting(null)
      }
      window.location.assign(data.url)
      return
    }

    if (provider === 'instagram') {
      const data = await connect_instagram()
      if (!data?.url) throw new Error('No Instagram Authorization URL returned from the API')
      if (data.success === false) {
        setError(data.response.data.message || 'Failed to connect Instagram Integration')
        setConnecting(null)
      }
      window.location.assign(data.url)
      return
    }
  }

  const handleDisconnect = async (id, provider) => {
    setDisconnecting(id)
    setError('')
    setSuccess('')

    const confirmed = window.confirm(`Are you sure you want to disconnect ${provider} integration?`)
    if (!confirmed) {
      setDisconnecting(null)
      return
    }

    if (provider === 'google') {
      const data = await disconnect_google()
      if (data.success === false) {
        setError(data.response.data.message || 'Failed to disconnect Google Integration')
        setDisconnecting(null)
      }
      setSuccess('Google Integration disconnected successfully')
      setDisconnecting(null)
      return
    }
    if (provider === 'instagram') {
      const data = await disconnect_instagram()
      if (data.success === false) {
        setError(data.response.data.message || 'Failed to disconnect Instagram Integration')
        setDisconnecting(null)
      }
      setSuccess('Instagram Integration disconnected successfully')
      setDisconnecting(null)
      return
    }
  }

  return (
    <div
      className='relative min-h-screen text-white'
      style={{ background: gradient_bg }}
    >
      <div className="relative z-10">
        <header className="relative z-10 flex h-16 items-center justify-between px-4 sm:px-7">
          <Link to="/" className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-xl bg-white text-zinc-900 shadow-[0_10px_40px_rgba(255,255,255,0.12)]">
              <Workflow size={17} />
            </span>
            <span className="text-base font-semibold tracking-tight text-zinc-200">Automate AI</span>
          </Link>
          <Link
            to="/"
            className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <ArrowLeft size={15} />
            Back to chat
          </Link>
        </header>

        <div className="mx-auto max-w-3xl relative z-10 space-y-8 sm:mt-6">

          <div className="space-y-2">
            <p className="text-3xl font-semibold tracking-tight">Integrations</p>
            <p className="text-base text-zinc-400">Connect your account and let Automate AI handle tasks for you.</p>
          </div>

          <Separator className="border-zinc-800" />

          {error && <div className="text-red-500/20 text-sm">{error}</div>}
          {success && <div className="text-emerald-500 text-sm">{success}</div>}

          <div className="grid gap-4 sm:grid-cols-1">
            {integration_list.map((integration) => {
              const isConnected = integrations?.[integration.id]?.connected || false
              const Icon = integration.icon
              const isConnecting = connecting === integration.id
              const isDisconnecting = disconnecting === integration.id
              return <Card key={integration.id}
                className="rounded-2xl border border-white/10 bg-white/5 text-white shadow-[0_20px_60px_rgba(0,0,0,0.35),inset_0_0_0_1px_rgba(255,255,255,0.06)] backdrop-blur-xl transition hover:border-white/25 hover:bg-white/10 hover:shadow-[0_20px_60px_rgba(0,0,0,0.45),inset_0_0_0_1px_rgba(255,255,255,0.08)]"
              >
                <CardContent className="flex flex-col gap-5 py-2 px-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className='flex items-start gap-4'>
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl □bg-white □text-zinc-900 shadow-[0_8px_24px_rgba(255,255,255,0.1)]">
                      <Icon className="h-5 w-5" />
                    </div>

                    <div className='space-y-1'>
                      <div className='flex flex-wrap items-center gap-2 -mb-0.5'>
                        <h2 className="font-medium text-white text-lg">{integration.name}</h2>
                        {!connecting && isConnected && (
                          <Badge variant='secondary' className='gap-1 border border-emerald-500/20 bg-emerald-500/10 text-emerald-400'>
                            <Check size={12} />
                            Connected
                          </Badge>
                        )}
                      </div>
                      {/* <CardTitle className='sr-only'>{integration.name}</CardTitle> */}
                      <CardDescription className='max-w-md leading-relaxed text-zinc-500'>{integration.description}</CardDescription>
                      {isConnected && <p clasName='pt-1 tex-xs text-zinc-300'>
                        {`Connected as -> ${integrations?.[integration.id]?.email || integrations?.[integration.id]?.username || 'Unknown Email'}`}
                      </p>}
                    </div>
                  </div>
                  <div className='flex items-center gap-2 shrink-0'>
                    {isConnected ? (
                      <button
                        onClick={() => handleDisconnect(integration.id, integration.provider)}
                        disabled={isDisconnecting}
                        className='cursor-pointer rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50'
                      >
                        <Unplug size={16} className='-ml-1 mr-1 inline-block' />
                        {isDisconnecting ? 'Disconnecting...' : 'Disconnect'}
                      </button>
                    ) : (
                      <button
                        onClick={() => hanndleConnect(integration.id, integration.provider)}
                        disabled={isConnecting || integration.name === 'Instagram'}
                        aria-label='Instagram integration is currently unavailable!'
                        className='cursor-pointer rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50'
                      >
                        {isConnecting ? 'Connecting...' : integration.name === 'Instagram' ? 'Unavailable' :'Connect'}
                        {!isConnecting && integration.name === 'Instagram' ? '' : <ArrowUpRight size={16} className='ml-1 mr-1 inline-block' />}
                      </button>
                    )}
                  </div>
                </CardContent>
              </Card>
            })
            }
          </div>
        </div>
      </div>
    </div >
  )
}

export default Integration