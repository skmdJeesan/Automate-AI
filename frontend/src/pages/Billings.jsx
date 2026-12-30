import { create_order, verify_order } from '@/features/payment.js'
import { ArrowLeft, ArrowRight, Check, Coins, Crown, Sparkles, Users, Workflow, Zap } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

const gradientBg = 'radial-gradient(ellipse 80% 60% at 50% 0%, #202127 0%, #15161a 55%, #101114 100%)'
const plans = [
  {
    id: 'starter',
    name: 'Starter',
    description: 'Try Automate AI and explore the possibilities.',
    price: 'Free',
    credits: 100,
    icon: Zap,
    features: ['100 free credits', 'Basic AI chat', 'Explore AI agents', 'Standard access'],
    button_text: 'Current Plan',
    disabled: true
  },
  {
    id: 'pro',
    name: 'Pro',
    description: 'For developers who want to do more with AI.',
    price: 99,
    credits: 500,
    icon: Crown,
    features: ['500 credits', 'Advanced AI conversations', 'Access to AI tools', 'Automate everyday tasks', 'One-time payment'],
    button_text: 'Get Pro',
    popular: true,
    disabled: false
  },
  {
    id: 'team',
    name: 'Team',
    description: 'More credits for demanding AI workflows.',
    price: 299,
    credits: 2000,
    icon: Users,
    features: ['2,000 credits', 'Advanced AI conversations', 'Access to AI tools', 'Run complex workflows', 'One-time payment'],
    button_text: 'Get Team',
    disabled: false
  }
]

const Billings = () => {
  const [loadingPlan, setLoadingPlan] = useState(null)
  const [purchaseError, setPurchaseError] = useState('')
  const [purchaseMessage, setPurchaseMessage] = useState('')

  const handlePurchase = async (planId) => {
    if (planId === 'starter' || loadingPlan) return

    setLoadingPlan(planId)
    setPurchaseError('')
    setPurchaseMessage('')

    try {
      const orderData = await create_order(planId)
      const { order, plan: purchasedPlan, key_id } = orderData || {}
      if (!order?.id || !key_id) {
        throw new Error('Invalid order response from server.')
      }
      if (typeof window.Razorpay !== 'function') {
        throw new Error('Razorpay Checkout did not load. Refresh the page and try again.')
      }

      const options = {
        key: key_id,
        amount: order.amount,
        currency: order.currency,
        name: 'Automate AI',
        description: `${purchasedPlan.name} Plan - ${purchasedPlan.credits} Credits`,
        order_id: order.id,
        handler: async (response) => {
          try {
            await verify_order(response)
            setPurchaseMessage(`Payment verified. ${purchasedPlan.credits} credits added.`)
          } catch (error) {
            setPurchaseError(error.response?.data?.message || error.message || 'Could not verify your payment.')
          } finally {
            setLoadingPlan(null)
          }
        },
        modal: {
          ondismiss: () => setLoadingPlan(null)
        }
      }

      const checkout = new window.Razorpay(options)
      checkout.open()
    } catch (error) {
      setPurchaseError(error.response?.data?.message || error.message || 'Could not start checkout.')
      setLoadingPlan(null)
    }
  }
  return (
    <div
      className="relative min-h-screen overflow-hidden text-white"
      style={{ background: gradientBg }}
    >
      <header className="relative z-10 flex h-14 items-center justify-between px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg bg-white text-zinc-900 shadow-[0_10px_40px_rgba(255,255,255,0.12)]">
            <Workflow size={15} />
          </span>
          <span className="text-sm font-semibold tracking-tight text-zinc-200">Automate AI</span>
        </Link>
        <Link
          to="/"
          className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
        >
          <ArrowLeft size={14} />
          Back to chat
        </Link>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-[1240px] px-4 pb-8 pt-3 sm:px-6 lg:px-8">
        <section className="mx-auto max-w-3xl text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.06] px-3 py-1 text-xs font-medium text-zinc-300">
            <Sparkles size={13} className="text-violet-300" />
            Simple, transparent pricing
          </div>
          <h1 className="text-3xl font-semibold leading-tight tracking-[-0.04em] text-white sm:text-4xl lg:text-[48px]">
            Unlock more with <span className="text-violet-300">Automate AI.</span>
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-6 text-zinc-400 sm:text-base">
            Get the credits you need to chat with AI, use powerful tools, and automate your everyday tasks.
          </p>
        </section>

        {purchaseError && (
          <p role="alert" className="mx-auto mt-5 max-w-2xl text-center text-sm text-red-400">
            {purchaseError}
          </p>
        )}
        {purchaseMessage && (
          <p role="status" className="mx-auto mt-5 max-w-2xl text-center text-sm text-emerald-400">
            {purchaseMessage}
          </p>
        )}

        <section aria-label="Pricing plans" className="mx-auto mt-10 grid max-w-[1200px] grid-cols-1 items-stretch gap-5 md:grid-cols-3 md:gap-4">
          {plans.map((plan) => {
            const PlanIcon = plan.icon
            return (
              <article
                key={plan.id}
                className={`relative flex min-w-0 flex-col overflow-visible rounded-[20px] border bg-white/[0.035] ${
                  plan.popular
                    ? 'border-white/20 bg-white/[0.065] shadow-[0_18px_70px_rgba(0,0,0,0.16)]'
                    : 'border-white/[0.08]'
                }`}
              >
                {plan.popular && (
                  <span className="absolute left-1/2 top-0 z-10 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-white px-3.5 py-1 text-[11px] font-medium text-zinc-900">
                    Most Popular
                  </span>
                )}

                <div className="flex flex-1 flex-col p-5 sm:p-6">
                  <div className={`grid size-11 place-items-center rounded-xl ${
                    plan.popular ? 'bg-white text-zinc-900' : 'bg-white/[0.07] text-zinc-300'
                  }`}>
                    <PlanIcon size={20} strokeWidth={1.8} />
                  </div>

                  <h2 className="mt-5 text-lg font-semibold tracking-tight">{plan.name}</h2>
                  <p className="mt-1 min-h-5 text-[13px] leading-5 text-zinc-400">{plan.description}</p>

                  <div className="mt-5 flex min-h-10 items-baseline gap-2">
                    {plan.price === 'Free' ? (
                      <span className="text-4xl font-semibold leading-none tracking-[-0.04em]">Free</span>
                    ) : (
                      <>
                        <span className="text-base text-zinc-400">₹</span>
                        <span className="text-4xl font-semibold leading-none tracking-[-0.04em]">{plan.price}</span>
                        <span className="text-xs text-zinc-500">/ once</span>
                      </>
                    )}
                  </div>

                  <div className="mt-5 flex items-center gap-2 rounded-xl border border-white/[0.04] bg-black/20 px-3.5 py-2.5 text-[13px] font-medium text-zinc-200">
                    <Coins size={16} className="shrink-0 text-violet-300" />
                    {plan.credits.toLocaleString('en-IN')} credits
                  </div>
                </div>

                <div className="border-t border-white/[0.07] px-5 pb-5 pt-4 sm:px-6 sm:pb-6">
                  <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.08em] text-zinc-500">What’s included</p>
                  <ul className="space-y-3">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5 text-[13px] leading-5 text-zinc-300">
                        <Check size={15} className="mt-0.5 shrink-0 text-zinc-400" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>

                  <button
                    type="button"
                    onClick={() => handlePurchase(plan.id)}
                    disabled={plan.disabled || Boolean(loadingPlan)}
                    className={`mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-semibold transition-colors ${
                      plan.popular
                        ? 'bg-white text-zinc-900 hover:bg-zinc-200'
                        : 'bg-white/[0.07] text-zinc-200 hover:bg-white/[0.11]'
                    } disabled:cursor-default disabled:hover:bg-white/[0.07] cursor-pointer`}
                  >
                    {loadingPlan === plan.id ? 'Opening checkout…' : plan.button_text}
                    {!plan.disabled && <ArrowRight size={16} />}
                  </button>
                </div>
              </article>
            )
          })}
        </section>
      </main>
    </div>
  )
}

export default Billings